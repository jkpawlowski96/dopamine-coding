#!/usr/bin/env python3
"""
Minimal zero-dependency POSIX PTY bridge for Dopamine Coding.
Spawns any CLI (agy, claude, zsh, tmux...) inside a real OS pseudo-terminal so full
interactive TUI, slash commands, colors, prompts, and SIGWINCH resize work 1:1.

Protocol (newline-delimited JSON):
  stdin  -> {"type":"input","data":"..."}
         -> {"type":"resize","cols":120,"rows":36}
         -> {"type":"signal","sig":"SIGINT"|"SIGTERM"}
  stdout <- {"type":"ready","pid":12345}
         <- {"type":"data","b64":"..."}
         <- {"type":"exit","code":0}
"""

import base64
import errno
import fcntl
import json
import os
import pty
import select
import signal
import struct
import sys
import termios


def signal_fg_group(master_fd: int, root_pid: int, sig: int) -> None:
    """Wysyła sygnał (np. SIGWINCH / SIGTERM) do aktywnej grupy procesów PTY (kluczowe dla Claude Code / Ink)."""
    sent = False
    try:
        fg_pgrp = os.tcgetpgrp(master_fd)
        if fg_pgrp > 0:
            os.killpg(fg_pgrp, sig)
            sent = True
    except OSError:
        pass
    try:
        os.killpg(root_pid, sig)
        sent = True
    except OSError:
        pass
    if not sent:
        try:
            os.kill(root_pid, sig)
        except OSError:
            pass


def set_winsize(fd: int, rows: int, cols: int) -> None:
    rows = max(4, min(300, int(rows)))
    cols = max(20, min(500, int(cols)))
    winsize = struct.pack("HHHH", rows, cols, 0, 0)
    try:
        fcntl.ioctl(fd, termios.TIOCSWINSZ, winsize)
    except OSError:
        pass


def emit(obj: dict) -> None:
    try:
        sys.stdout.write(json.dumps(obj, separators=(",", ":")) + "\n")
        sys.stdout.flush()
    except BrokenPipeError:
        sys.exit(0)


def main() -> int:
    if len(sys.argv) < 5:
        sys.stderr.write("Usage: ptyBridge.py <cols> <rows> <cwd> <cmd> [args...]\n")
        return 2

    cols = int(sys.argv[1])
    rows = int(sys.argv[2])
    cwd = sys.argv[3]
    cmd = sys.argv[4:]

    pid, master_fd = pty.fork()
    if pid == 0:
        # Child inside real PTY — ustaw rozmiar TIOCSWINSZ PRZED execvp, żeby Claude/Ink od razu widział dokładne cols×rows!
        set_winsize(0, rows, cols)
        try:
            os.chdir(cwd)
        except OSError:
            pass
        os.environ["TERM"] = "xterm-256color"
        os.environ["COLORTERM"] = "truecolor"
        # Nie ustawiaj COLUMNS/LINES w env — prawdziwe terminale polegają wyłącznie na TIOCSWINSZ,
        # bo zamrożone env.COLUMNS potrafi nadpisać rzeczywistą szerokość po resize w Node/Ink.
        os.environ.pop("COLUMNS", None)
        os.environ.pop("LINES", None)
        os.environ.setdefault("LANG", "en_US.UTF-8")
        try:
            os.execvp(cmd[0], cmd)
        except OSError as exc:
            sys.stderr.write(f"Failed to launch {cmd[0]}: {exc}\n")
            os._exit(127)

    # Parent: configure size and non-blocking reads
    set_winsize(master_fd, rows, cols)
    emit({"type": "ready", "pid": pid})

    stdin_fd = sys.stdin.fileno()
    for fd in (master_fd, stdin_fd):
        flags = fcntl.fcntl(fd, fcntl.F_GETFL)
        fcntl.fcntl(fd, fcntl.F_SETFL, flags | os.O_NONBLOCK)

    stdin_buf = b""
    stdin_open = True
    child_exited = False
    exit_code = 0

    def terminate_child(_signum=None, _frame=None):
        signal_fg_group(master_fd, pid, signal.SIGTERM)

    signal.signal(signal.SIGTERM, terminate_child)
    signal.signal(signal.SIGINT, terminate_child)

    while True:
        rlist = [master_fd]
        if stdin_open:
            rlist.append(stdin_fd)

        try:
            ready, _, _ = select.select(rlist, [], [], 0.15)
        except InterruptedError:
            continue
        except (ValueError, OSError):
            break

        if master_fd in ready:
            try:
                chunk = os.read(master_fd, 16384)
                if chunk:
                    emit({"type": "data", "b64": base64.b64encode(chunk).decode("ascii")})
                else:
                    # EOF on PTY master
                    break
            except OSError as exc:
                if exc.errno in (errno.EIO, errno.EBADF):
                    break
                if exc.errno not in (errno.EAGAIN, errno.EWOULDBLOCK):
                    break

        if stdin_open and stdin_fd in ready:
            try:
                raw = os.read(stdin_fd, 16384)
                if not raw:
                    stdin_open = False
                else:
                    stdin_buf += raw
                    while b"\n" in stdin_buf:
                        line, stdin_buf = stdin_buf.split(b"\n", 1)
                        if not line.strip():
                            continue
                        try:
                            msg = json.loads(line.decode("utf-8", errors="replace"))
                        except Exception:
                            continue
                        mtype = msg.get("type")
                        if mtype == "input":
                            data = msg.get("data", "")
                            if isinstance(data, str) and data:
                                payload = data.encode("utf-8", errors="replace")
                                view = memoryview(payload)
                                while view:
                                    try:
                                        written = os.write(master_fd, view)
                                        view = view[written:]
                                    except BlockingIOError:
                                        select.select([], [master_fd], [], 0.05)
                                    except OSError:
                                        break
                        elif mtype == "resize":
                            r = msg.get("rows", rows)
                            c = msg.get("cols", cols)
                            set_winsize(master_fd, r, c)
                            signal_fg_group(master_fd, pid, signal.SIGWINCH)
                        elif mtype == "signal":
                            sig_name = msg.get("sig", "SIGINT")
                            sig = getattr(signal, sig_name, signal.SIGINT)
                            signal_fg_group(master_fd, pid, sig)
            except OSError as exc:
                if exc.errno not in (errno.EAGAIN, errno.EWOULDBLOCK):
                    stdin_open = False

        if not child_exited:
            try:
                wpid, status = os.waitpid(pid, os.WNOHANG)
                if wpid == pid:
                    child_exited = True
                    if os.WIFEXITED(status):
                        exit_code = os.WEXITSTATUS(status)
                    elif os.WIFSIGNALED(status):
                        exit_code = 128 + os.WTERMSIG(status)
                    # Drain any remaining bytes on master_fd before exiting
                    while True:
                        try:
                            rem = os.read(master_fd, 16384)
                            if not rem:
                                break
                            emit({"type": "data", "b64": base64.b64encode(rem).decode("ascii")})
                        except OSError:
                            break
                    break
            except ChildProcessError:
                child_exited = True
                break

    if not child_exited:
        try:
            _, status = os.waitpid(pid, 0)
            if os.WIFEXITED(status):
                exit_code = os.WEXITSTATUS(status)
            elif os.WIFSIGNALED(status):
                exit_code = 128 + os.WTERMSIG(status)
        except ChildProcessError:
            pass

    try:
        os.close(master_fd)
    except OSError:
        pass

    emit({"type": "exit", "code": exit_code})
    return 0


if __name__ == "__main__":
    sys.exit(main())

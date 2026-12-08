/**
 * Reads a Dopamine Coding environment variable (`DC_<NAME>`), falling back to legacy `DR_<NAME>`
 * for backwards compatibility with existing user setups.
 */
export function dcEnv(name: string, env: NodeJS.ProcessEnv = process.env): string | undefined {
  const modern = env[`DC_${name}`];
  if (modern !== undefined && modern !== '') return modern;
  const legacy = env[`DR_${name}`];
  return legacy !== undefined && legacy !== '' ? legacy : undefined;
}

/**
 * Where the agent service listens.
 *
 * Loopback by default and configurable only through the environment, because
 * on the deployed box the agent is a separate systemd unit on the same host.
 * This is deliberately the console's *entire* knowledge of the agent: no SDK,
 * no provider client, no API key. See `.clinerules/04-control-panel.md`
 * invariant 4.
 */
export const AGENT_ORIGIN = process.env.AGENT_ORIGIN ?? "http://127.0.0.1:8787";

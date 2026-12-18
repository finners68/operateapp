import { handleAutomation } from '../_shared/automation.ts';
// Wrap the handler: Deno.serve passes connection info as a second argument,
// which handleAutomation would otherwise treat as a fixed action name.
Deno.serve((req: Request) => handleAutomation(req));

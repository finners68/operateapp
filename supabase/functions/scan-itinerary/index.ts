// Legacy endpoint shares membership and fail-closed rate checks with the proxy.
import { handleAutomation } from '../_shared/automation.ts';
Deno.serve((req: Request) => handleAutomation(req, 'basics'));

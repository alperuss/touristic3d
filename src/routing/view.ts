/** The router's window onto the merged pavement network. `Graph` already has the right shape; this keeps the router independent of it. */
import type { Nets } from '../geo/nets';
import type { WalkView } from './walk';

export const walkView = (nets: Nets): WalkView => nets.walk;

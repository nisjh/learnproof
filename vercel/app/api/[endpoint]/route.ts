import { gateway } from '../../../lib/gateway.mjs';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 120;
export async function GET(req: Request) { return gateway(req); }
export async function POST(req: Request) { return gateway(req); }

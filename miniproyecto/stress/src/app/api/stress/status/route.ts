import { NextResponse } from 'next/server';
export const dynamic = 'force-dynamic';

import { getStatus } from '@/lib/stressEngine';
export async function GET() {
  return NextResponse.json(getStatus());
}

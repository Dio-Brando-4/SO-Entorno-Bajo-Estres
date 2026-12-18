import { NextResponse } from 'next/server';
import { startMechanism, type Mechanism } from '@/lib/stressEngine';

const valid: Mechanism[] = ['httpFlood', 'queryFlood', 'insertFlood', 'lockContention'];

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const mechanism = body?.mechanism as Mechanism;
    if (!valid.includes(mechanism)) {
      return NextResponse.json({ ok: false, error: 'Mecanismo inválido' }, { status: 400 });
    }
    const config = (body?.config && typeof body.config === 'object') ? body.config : {};
    const result = await startMechanism(mechanism, config);
    return NextResponse.json(result);
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || String(e) }, { status: 500 });
  }
}

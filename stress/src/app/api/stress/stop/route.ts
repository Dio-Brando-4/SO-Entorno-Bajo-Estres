import { NextResponse } from 'next/server';
import { stopMechanism, stopAll, type Mechanism } from '@/lib/stressEngine';

const valid: Mechanism[] = ['httpFlood', 'queryFlood', 'insertFlood', 'lockContention'];

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    if (body?.all) return NextResponse.json(stopAll());
    const mechanism = body?.mechanism as Mechanism;
    if (!valid.includes(mechanism)) {
      return NextResponse.json({ ok: false, error: 'Mecanismo inválido' }, { status: 400 });
    }
    return NextResponse.json(stopMechanism(mechanism));
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || String(e) }, { status: 500 });
  }
}

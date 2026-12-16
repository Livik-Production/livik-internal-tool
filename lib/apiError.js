import { NextResponse } from 'next/server';

export function errorResponse(error, fallback) {
  return NextResponse.json(
    { error: error?.message ?? fallback, fields: error?.fields },
    { status: error?.status ?? 400 }
  );
}

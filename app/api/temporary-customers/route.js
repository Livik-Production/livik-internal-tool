import { NextResponse } from 'next/server';
import {
  createTemporaryCustomer,
  getAllTemporaryCustomers,
} from '../../../lib/temporaryCustomerService.js';
import { errorResponse } from '../../../lib/apiError.js';

export async function GET(req) {
  try {
    const url = new URL(req.url);
    const data = await getAllTemporaryCustomers({
      status: url.searchParams.get('status') ?? undefined,
      q: url.searchParams.get('q') ?? undefined,
    });
    return NextResponse.json(JSON.parse(JSON.stringify(data)));
  } catch (error) {
    console.error('GET /api/temporary-customers error:', error);
    return NextResponse.json({ error: 'Failed to fetch temporary customers' }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    const created = await createTemporaryCustomer(await req.json());
    return NextResponse.json(JSON.parse(JSON.stringify(created)), { status: 201 });
  } catch (error) {
    console.error('POST /api/temporary-customers error:', error);
    return errorResponse(error, 'Failed to create temporary customer');
  }
}

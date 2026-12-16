import { NextResponse } from 'next/server';
import { searchRealCustomers } from '../../../../lib/temporaryCustomerService.js';

// Real customers for the quotation "Copy Existing Customer" picker (name / mobile).
export async function GET(req) {
  try {
    const url = new URL(req.url);
    const data = await searchRealCustomers({
      q: url.searchParams.get('q') ?? undefined,
      limit: url.searchParams.get('limit') ?? undefined,
    });
    return NextResponse.json(JSON.parse(JSON.stringify(data)));
  } catch (error) {
    console.error('GET /api/customers/search error:', error);
    return NextResponse.json({ error: 'Failed to search customers' }, { status: 500 });
  }
}

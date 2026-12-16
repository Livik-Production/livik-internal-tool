import { NextResponse } from 'next/server';
import {
  createCustomer,
  getAllCustomers,
} from '../../../lib/customerService.js';
import { parseRequest } from '../../../lib/parseCustomerRequest.js';
import { uploadCustomerDocument } from '../../../lib/customerDocumentService.ts';

export async function GET(req) {
  try {
    const url = new URL(req.url);

    const name = url.searchParams.get('name') ?? undefined;
    const mobile = url.searchParams.get('mobile') ?? undefined;
    const gstnNumber = url.searchParams.get('gstnNumber') ?? undefined;

    const customers = await getAllCustomers({ name, mobile, gstnNumber });
    return NextResponse.json(JSON.parse(JSON.stringify(customers)));
  } catch (error) {
    console.error('GET /api/customers error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch customers' },
      { status: 500 }
    );
  }
}

export async function POST(req) {
  try {
    const { body, file } = await parseRequest(req);

    if (file && typeof file === 'object' && file.name) {
       const customerName = body.name || 'unknown-customer';
       const key = await uploadCustomerDocument(customerName, file);
       body.uploads = key;
    } else if (body.uploads === 'null' || !body.uploads || typeof body.uploads === 'object') {
       body.uploads = null;
    }

    const created = await createCustomer(body);

    return NextResponse.json(JSON.parse(JSON.stringify(created)), {
      status: 201,
    });
  } catch (error) {
    console.error('POST /api/customers error:', error);
    return NextResponse.json(
      { error: error.message ?? 'Failed to create customer' },
      { status: 400 }
    );
  }
}


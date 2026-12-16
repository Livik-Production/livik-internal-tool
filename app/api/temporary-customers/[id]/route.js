import { NextResponse } from 'next/server';
import {
  getTemporaryCustomerById,
  updateTemporaryCustomer,
} from '../../../../lib/temporaryCustomerService.js';
import { errorResponse } from '../../../../lib/apiError.js';

export async function GET(req, context) {
  try {
    const { id } = await context.params;
    const t = await getTemporaryCustomerById(id);
    return NextResponse.json(JSON.parse(JSON.stringify(t)));
  } catch (error) {
    console.error('GET /api/temporary-customers/[id] error:', error);
    return errorResponse(error, 'Failed to fetch temporary customer');
  }
}

export async function PUT(req, context) {
  try {
    const { id } = await context.params;
    const t = await updateTemporaryCustomer(id, await req.json());
    return NextResponse.json(JSON.parse(JSON.stringify(t)));
  } catch (error) {
    console.error('PUT /api/temporary-customers/[id] error:', error);
    return errorResponse(error, 'Failed to update temporary customer');
  }
}

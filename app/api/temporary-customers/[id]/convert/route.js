import { NextResponse } from 'next/server';
import { convertTemporaryCustomer } from '../../../../../lib/temporaryCustomerService.js';
import { parseRequest } from '../../../../../lib/parseCustomerRequest.js';
import { uploadCustomerDocument } from '../../../../../lib/customerDocumentService.ts';
import { errorResponse } from '../../../../../lib/apiError.js';

export async function POST(req, context) {
  try {
    const { id } = await context.params;
    const { body, file } = await parseRequest(req);

    if (file && typeof file === 'object' && file.name) {
      body.uploads = await uploadCustomerDocument(body.name || 'unknown-customer', file);
    } else if (body.uploads === 'null' || !body.uploads || typeof body.uploads === 'object') {
      body.uploads = null;
    }

    const result = await convertTemporaryCustomer(id, body);
    return NextResponse.json(JSON.parse(JSON.stringify(result)), { status: 201 });
  } catch (error) {
    console.error('POST /api/temporary-customers/[id]/convert error:', error);
    return errorResponse(error, 'Failed to convert temporary customer');
  }
}

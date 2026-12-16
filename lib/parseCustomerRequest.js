// Parses JSON or multipart customer payloads (shared by customer + conversion APIs)
export async function parseRequest(req) {
  const contentType = req.headers.get('content-type') || '';
  if (contentType.includes('multipart/form-data')) {
    const formData = await req.formData();
    const body = Object.fromEntries(formData.entries());
    
    if (body.invoiceFromDay) body.invoiceFromDay = parseInt(body.invoiceFromDay, 10);
    if (body.invoiceToDay) body.invoiceToDay = parseInt(body.invoiceToDay, 10);
    if (body.reminderDaysBefore) body.reminderDaysBefore = parseInt(body.reminderDaysBefore, 10);
    if (body.reminderEnabled === 'true') body.reminderEnabled = true;
    if (body.reminderEnabled === 'false') body.reminderEnabled = false;
    
    const file = formData.get('uploads');
    return { body, file };
  } else {
    const body = await req.json();
    return { body, file: null };
  }
}

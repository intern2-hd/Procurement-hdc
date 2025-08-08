// Function to convert Date format
export function convertDateFormat(dateString: string) {
  if (!dateString) {
    return null;
  }
  const parts = dateString.split("-");

  // Check if we have exactly three parts (year, month, day)
  if (parts.length === 3) {
    const year = parts[0];
    const month = parts[1];
    const day = parts[2];

    // Reassemble in dd-mm-yyyy format
    return `${day}-${month}-${year}`;
  } else {
    console.error("Invalid date format. Expected yyyy-mm-dd.");
    return null;
  }
}

// Function to convert several vendor ids to vendor names
export function convertVendorFormat(vendor_id: string, vendorMap: any) {
  const vendor_id_arr = vendor_id.split(",");
  let vendor_code_arr = [];
  for (let i = 0; i < vendor_id_arr.length; i++) {
    vendor_code_arr.push(vendorMap[vendor_id_arr[i].trim()]);
  }
  return vendor_code_arr.join(", ");
}

// Function to convert date to DB Format
export function convertDBDateFormat(dateValue: string | Date) {
  const date = new Date(dateValue);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1);
  const day = String(date.getDate());

  return `${year}-${month}-${day}`;
}

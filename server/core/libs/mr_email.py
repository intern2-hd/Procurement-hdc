from flask import current_app, send_file
from flask_mail import Mail, Message
import os
from io import BytesIO
import pandas as pd


def _get_env(*names, default=None):
    """Return the first non-empty environment variable value among names."""
    for name in names:
        val = os.getenv(name)
        if val is not None and str(val).strip() != "":
            return val
    return default


def _get_portal_base_url(portal_url=None):
    base_url = (
        portal_url
        or _get_env(
            "PORTAL_URL",
            "FRONTENDURL",
            "FRONTEND_URL",
            "APPBASEURL",
            "APP_BASE_URL",
            default="https://procure.hairdrama.in",
        )
    ).rstrip("/")
    if not base_url or "localhost" in base_url or "127.0.0.1" in base_url:
        return "https://procure.hairdrama.in"
    return base_url


def setup_mail():
    mail_port = _get_env("MAILPORT", "MAIL_PORT")
    current_app.config["MAIL_SERVER"] = "smtp.gmail.com"
    current_app.config["MAIL_PORT"] = (
        int(mail_port) if mail_port and str(mail_port).isdigit() else mail_port
    )
    current_app.config["MAIL_USE_TLS"] = False
    current_app.config["MAIL_USE_SSL"] = True
    current_app.config["MAIL_USERNAME"] = _get_env("MAILUSERNAME", "MAIL_USERNAME")
    current_app.config["MAIL_PASSWORD"] = _get_env("MAILPASSWORD", "MAIL_PASSWORD")
    current_app.config["MAIL_DEFAULT_SENDER"] = _get_env(
        "MAILDEFAULTSENDER", "MAIL_DEFAULT_SENDER"
    )
    current_app.config["MAIL_DEBUG"] = False
    mail = Mail(current_app)
    return mail


def po_approval_mail(mrid, po_number, mremail, vendor_code):
    mail = setup_mail()

    mail_body = f"""
    <h2> MR with Number {mrid} and PO Number {po_number} with Vendor {vendor_code} has been Approved. </h2>
    """

    cc_emails = os.getenv("CC")
    cc_list = (
        [email.strip() for email in cc_emails.split(",") if email.strip()]
        if cc_emails
        else []
    )
    if mremail:
        cc_list.append(mremail)
    recipients = list(filter(None, [_get_env("MAILRECIPIENT", "MAIL_RECIPIENT")]))
    msg = Message("Done", recipients=recipients, html=mail_body, cc=cc_list)
    msg.subject = f"#MR - {mrid} - {po_number} - Approved!!!"
    mail.send(msg)
    print(f"{mrid} - Approval Email Sent!!!")


def po_release_mail(
    mrid,
    po_number,
    mremail,
    vendor_code,
    public_url,
    challan_url=None,
    is_job_work=False,
    vendor_email=None,
    po_filepath=None,
    challan_path=None,
    quality_terms_link=None,
):
    mail = setup_mail()

    mail_body = f"""
    <h2>MR {mrid} | PO {po_number} Released</h2>

    <p><b>Vendor:</b> {vendor_code}</p>

    <p>
        <b>Approved PO:</b><br>
        <a href="{public_url}">Download PO</a>
    </p>
    """

    if is_job_work and challan_url:
        mail_body += f"""
        <p>
            <b>Material Out Challan:</b><br>
            <a href="{challan_url}">Download Challan</a>
        </p>
        """

    if quality_terms_link:
        mail_body += f"""
        <p>
            <b>Quality & Return Terms:</b><br>
            Quality & Return Terms have been issued for PO Requisition <b>{po_number}</b> by HairDramaCo.<br>
            Review & approval link: <a href="{quality_terms_link}">{quality_terms_link}</a>
        </p>
        """

    # --- recipients ---
    recipients = [_get_env("MAILRECIPIENT", "MAIL_RECIPIENT")]
    # recipients = ["shiva@hairdramacompany.com"]

    cc_list = []
    if os.getenv("CC"):
        cc_list.extend([e.strip() for e in os.getenv("CC").split(",")])

    if mremail:
        cc_list.append(mremail)

    if is_job_work:
        cc_list.append("inv.ahmd@hairdramacompany.com")

    # remove duplicates
    recipients = list(set(filter(None, recipients)))
    cc_list = list(set(filter(None, cc_list)))

    msg = Message(
        subject=f"#MR-{mrid} | PO-{po_number} Released",
        recipients=recipients,
        cc=cc_list,
        html=mail_body,
    )

    mail.send(msg)
    print(f"PO Release internal mail sent for MR {mrid} (JobWork={is_job_work})")

    # --- Send official email to vendor if email exists ---
    if vendor_email:
        print(
            f"[PO Release Email] 📤 Dispatching official vendor PO email to {vendor_email} (Quality Terms: {'INCLUDED' if quality_terms_link else 'NONE'})..."
        )
        vendor_mail_body = f"""
        <p>Dear {vendor_code},</p>
        <p>We are pleased to share the newly released Purchase Order <b>{po_number}</b> with you.</p>
        <p>Please find the official PO document attached for your reference and processing.</p>
        """

        if is_job_work and challan_url:
            vendor_mail_body += """
            <p>Additionally, please find the Material Out Challan attached.</p>
            """

        if quality_terms_link:
            vendor_mail_body += f"""
            <div style="margin-top: 16px; padding: 14px 18px; border-left: 4px solid #7C3AED; background-color: #f9f7ff; border-radius: 4px; font-family: sans-serif;">
                <p style="margin: 0 0 8px 0; font-size: 15px; font-weight: bold; color: #5B21B6;">
                    Quality & Return Terms Acknowledgement Required
                </p>
                <p style="margin: 0 0 12px 0; font-size: 14px; line-height: 1.5; color: #1F2937;">
                    Quality & Return Terms have been issued for PO Requisition <b>{po_number}</b> by HairDramaCo.
                    Please review the terms including return policy, replacement conditions, and fault tolerance, and confirm your acceptance or rejection here:
                </p>
                <p style="margin: 0 0 12px 0;">
                    <a href="{quality_terms_link}" style="display: inline-block; padding: 10px 20px; background-color: #7C3AED; color: #ffffff; text-decoration: none; border-radius: 6px; font-weight: bold; font-size: 14px;">
                        Review Quality & Return Terms
                    </a>
                </p>
                <p style="margin: 0 0 8px 0; font-size: 13px; color: #4B5563;">
                    Link: <a href="{quality_terms_link}" style="color: #7C3AED;">{quality_terms_link}</a>
                </p>
                <p style="margin: 0; font-size: 13px; font-weight: bold; color: #DC2626;">
                    Your response is required to proceed.
                </p>
            </div>
            """

        vendor_mail_body += """
        <br>
        <p>Best Regards,</p>
        <p><b>Hair Drama Company</b></p>
        """

        vendor_msg = Message(
            subject=f"Purchase Order Released: {po_number}",
            recipients=[vendor_email],
            html=vendor_mail_body,
        )

        # Attach the PO PDF
        if po_filepath and os.path.exists(po_filepath):
            with open(po_filepath, "rb") as f:
                vendor_msg.attach(
                    f"{po_number.replace('/', '_')}.pdf", "application/pdf", f.read()
                )

        # Attach the Challan PDF
        if is_job_work and challan_path and os.path.exists(challan_path):
            with open(challan_path, "rb") as f:
                challan_filename = os.path.basename(challan_path)
                vendor_msg.attach(challan_filename, "application/pdf", f.read())

        try:
            mail.send(vendor_msg)
            print(
                f"[PO Release Email] ✅ Official Vendor PO Release mail sent for MR {mrid} to {vendor_email}"
            )
        except Exception as e:
            print(
                f"[PO Release Email] ❌ Failed to send Official Vendor PO Release mail: {e}"
            )
    else:
        print(
            f"[PO Release Email] ⚠️ Vendor email SKIPPED for MR {mrid}: No vendor_email address on record for '{vendor_code}'!"
        )


def send_accepted_terms_email(
    mrid,
    po_number,
    vendor_name,
    vendor_email,
    mremail,
    merged_pdf_path,
):
    """
    Sends the merged PO + accepted-terms PDF to the vendor and internal team
    after the vendor has accepted Quality & Return Terms.

    Args:
        mrid            : MR database id
        po_number       : PO number string
        vendor_name     : Vendor display name
        vendor_email    : Vendor email address (can be None — skips vendor send)
        mremail         : MR owner email (CC'd on internal mail)
        merged_pdf_path : Absolute path to the merged PDF file (local)
    """
    mail = setup_mail()
    safe_po = (po_number or str(mrid)).replace("/", "_")

    # --- Internal notification ---
    internal_body = f"""
    <h2>MR {mrid} | PO {po_number} — Terms Accepted by Vendor</h2>
    <p><b>Vendor:</b> {vendor_name}</p>
    <p>The vendor has accepted the Quality &amp; Return Terms.
       The merged PO + accepted-terms document is attached.</p>
    """
    recipients = list(
        filter(None, [os.getenv("MAILRECIPIENT") or os.getenv("MAIL_RECIPIENT")])
    )
    cc_list = list(
        filter(
            None,
            [e.strip() for e in (os.getenv("CC") or "").split(",") if e.strip()]
            + [mremail],
        )
    )

    internal_msg = Message(
        subject=f"#MR-{mrid} | PO-{po_number} — Vendor Accepted Terms",
        recipients=recipients,
        cc=list(set(cc_list)),
        html=internal_body,
    )
    if merged_pdf_path and os.path.exists(merged_pdf_path):
        with open(merged_pdf_path, "rb") as f:
            internal_msg.attach(
                f"{safe_po}_accepted_terms.pdf", "application/pdf", f.read()
            )
    try:
        mail.send(internal_msg)
        print(f"[AcceptedTermsEmail] [SUCCESS] Internal mail sent for MR {mrid}")
    except Exception as e:
        print(f"[AcceptedTermsEmail] [ERROR] Internal mail failed for MR {mrid}: {e}")

    # --- Vendor email ---
    if not vendor_email:
        print(
            f"[AcceptedTermsEmail] [WARN] No vendor email for MR {mrid} - skipping vendor send"
        )
        return

    vendor_body = f"""
    <p>Dear {vendor_name},</p>
    <p>Thank you for accepting the Quality &amp; Return Terms for Purchase Order
       <b>{po_number}</b>.</p>
    <p>Please find the Purchase Order along with your accepted Quality &amp; Return Terms
       attached to this email for your records.</p>
    <br>
    <p>Best Regards,</p>
    <p><b>Hair Drama Company</b></p>
    """
    vendor_msg = Message(
        subject=f"Purchase Order &amp; Accepted Terms: {po_number}",
        recipients=[vendor_email],
        html=vendor_body,
    )
    if merged_pdf_path and os.path.exists(merged_pdf_path):
        with open(merged_pdf_path, "rb") as f:
            vendor_msg.attach(
                f"{safe_po}_accepted_terms.pdf", "application/pdf", f.read()
            )
    try:
        mail.send(vendor_msg)
        print(
            f"[AcceptedTermsEmail] [SUCCESS] Vendor email sent for MR {mrid} -> {vendor_email}"
        )
    except Exception as e:
        print(
            f"[AcceptedTermsEmail] [ERROR] Vendor email failed for MR {mrid} -> {vendor_email}: {e}"
        )


def send_magic_link_email(email, magic_link_url):
    mail = setup_mail()

    mail_body = f"""
    <h2>Hi User</h2>
    <p>Click the link below to log in to your account. This link will expire in 15 minutes.</p>
    <a href="{magic_link_url}">Click here to log in</a>
    """
    msg = Message("Login Link", recipients=[email], html=mail_body)
    msg.subject = "One-Time Login Link"
    mail.send(msg)
    print(f"Magic link sent to - {email}")


def mail_structure(
    mrid,
    mrowner,
    mrdate,
    mrdetails,
    grn,
    vendorcode,
    poduedate,
    skuData,
    uomData,
    rateData,
    qtyData,
    amountBeforeTaxData,
    sgstData,
    cgstData,
    igstData,
    amountData,
    extraCharges,
    extraChargesRemarks,
    sgstExtraCharges,
    cgstExtraCharges,
    igstExtraCharges,
    extraChargesAmount,
    grossTotal,
    mrtype,
    departmentName,
    reason,
    location,
    paymentTerms,
    PrRemarks,
):

    pr_remarks_html = ""

    if PrRemarks:
        pr_remarks_html += """
    <tr style="background-color:#fff3cd;">
        <td colspan="8" style="padding:10px; border:1px solid #000; font-weight:bold;">
            Purchase Request Remarks
        </td>
    </tr>
    <tr style="background-color:#ffeeba; font-weight:bold;">
        <td style="padding:8px; border:1px solid #000;">PR ID</td>
        <td colspan="7" style="padding:8px; border:1px solid #000;">Remarks</td>
    </tr>
    """
        for pr in PrRemarks:
            pr_remarks_html += f"""
        <tr>
            <td style="padding:8px; border:1px solid #000;">{pr.get("prid")}</td>
            <td colspan="7" style="padding:8px; border:1px solid #000;">
                {pr.get("remarks") or "-"}
            </td>
        </tr>
        """

    table_rows = f"""
    <table style="width: 100%; border-collapse: collapse; font-family: Arial, sans-serif; margin-top: 20px;">
        {pr_remarks_html}
        <!-- Metadata Row 1 -->
        <tr style="background-color: #d6f5d6;">
            <td style="padding: 10px; border: 1px solid #000; font-weight: bold;">MR ID</td>
            <td style="padding: 10px; border: 1px solid #000;">{mrid}</td>
            <td style="padding: 10px; border: 1px solid #000; font-weight: bold;">MR Created By</td>
            <td style="padding: 10px; border: 1px solid #000;">{mrowner}</td>
            <td style="padding: 10px; border: 1px solid #000; font-weight: bold;">Date</td>
            <td style="padding: 10px; border: 1px solid #000;" colspan="3">{mrdate}</td>
        </tr>

        <!-- Metadata Row 2 -->
        <tr style="background-color: #d6f5d6;">
            <td style="padding: 10px; border: 1px solid #000; font-weight: bold;">Vendor Code</td>
            <td style="padding: 10px; border: 1px solid #000;">{vendorcode}</td>
            <td style="padding: 10px; border: 1px solid #000; font-weight: bold;">MR Type</td>
            <td style="padding: 10px; border: 1px solid #000;">{mrtype}</td>
            <td style="padding: 10px; border: 1px solid #000; font-weight: bold;">Details</td>
            <td style="padding: 10px; border: 1px solid #000;">{mrdetails}</td>
            <td style="padding: 10px; border: 1px solid #000; font-weight: bold;">PO Due Date</td>
            <td style="padding: 10px; border: 1px solid #000;">{poduedate}</td>
            <td style="padding: 10px; border: 1px solid #000; font-weight: bold;">PO Due Date</td>
            <td style="padding: 10px; border: 1px solid #000;">{grn}</td>
        </tr>

        <!-- Metadata Row 3 -->
        <tr style="background-color: #d6f5d6">
            <td style="padding: 10px; border: 1px solid #000; font-weight: bold;">Department</td>
            <td style="padding: 10px; border: 1px solid #000;">{departmentName}</td>
            <td style="padding: 10px; border: 1px solid #000; font-weight: bold;">Reason</td>
            <td style="padding: 10px; border: 1px solid #000;">{reason}</td>
            <td style="padding: 10px; border: 1px solid #000; font-weight: bold;">Location</td>
            <td style="padding: 10px; border: 1px solid #000;">{location}</td>
            <td style="padding: 10px; border: 1px solid #000; font-weight: bold;">Payment Terms</td>
            <td style="padding: 10px; border: 1px solid #000;">{paymentTerms}</td>
        </tr>


        <!-- Header Row -->
        <tr style="background-color: #388E3C; color: white; font-weight: bold;">
            <td style="padding: 12px; text-align: left; border: 1px solid #000;">Sr. No.</td>
            <td style="padding: 12px; text-align: left; border: 1px solid #000;">Item Code</td>
            <td style="padding: 12px; text-align: left; border: 1px solid #000;">Unit</td>
            <td style="padding: 12px; text-align: left; border: 1px solid #000;">Quantity</td>
            <td style="padding: 12px; text-align: left; border: 1px solid #000;">Rate</td>

            <td style="padding: 12px; text-align: left; border: 1px solid #000;">Amount Before Tax</td>
            <td style="padding: 12px; text-align: left; border: 1px solid #000;">Pr-Remarks</td>
            <td style="padding: 12px; text-align: left; border: 1px solid #000;">Tax</td>
            <td style="padding: 12px; text-align: left; border: 1px solid #000;">Amount</td>
        </tr>
"""

    for i in range(0, len(skuData)):
        pr_remark = (
            PrRemarks[i].get("remarks", "-")
            if PrRemarks and i < len(PrRemarks)
            else "-"
        )

        if igstData[i] == "":
            table_rows += f"""
                <tr style="background-color: {'#f2f2f2' if i % 2 == 0 else 'white'};">
                    <td style="padding: 12px; text-align: left; border: 1px solid #000;">{i + 1}</td>
                    <td style="padding: 12px; text-align: left; border: 1px solid #000;">{skuData[i]}</td>
                    <td style="padding: 12px; text-align: left; border: 1px solid #000;">{uomData[i]}</td>
                    <td style="padding: 12px; text-align: left; border: 1px solid #000;">{qtyData[i]}</td>
                    <td style="padding: 12px; text-align: left; border: 1px solid #000;">{rateData[i]}</td>
                    <td style="padding: 12px; text-align: left; border: 1px solid #000;">{amountBeforeTaxData[i]}</td>
                    <td style="padding: 12px; border: 1px solid #000;">{pr_remark}</td>
                    <td style="padding: 12px; text-align: left; border: 1px solid #000;">{sgstData[i]}</td>
                    <td style="padding: 12px; text-align: left; border: 1px solid #000;">{amountData[i]}</td>
                </tr>
            """
        else:
            table_rows += f"""
                <tr style="background-color: {'#f2f2f2' if i % 2 == 0 else 'white'};">
                    <td style="padding: 12px; text-align: left; border: 1px solid #000;">{i + 1}</td>
                    <td style="padding: 12px; text-align: left; border: 1px solid #000;">{skuData[i]}</td>
                    <td style="padding: 12px; text-align: left; border: 1px solid #000;">{uomData[i]}</td>
                    <td style="padding: 12px; text-align: left; border: 1px solid #000;">{qtyData[i]}</td>
                    <td style="padding: 12px; text-align: left; border: 1px solid #000;">{rateData[i]}</td>
                    <td style="padding: 12px; text-align: left; border: 1px solid #000;">{amountBeforeTaxData[i]}</td>
                     <td style="padding: 12px; border: 1px solid #000;">{pr_remark}</td>
                    <td style="padding: 12px; text-align: left; border: 1px solid #000;">{igstData[i]}</td>
                    <td style="padding: 12px; text-align: left; border: 1px solid #000;">{amountData[i]}</td>
                </tr>
            """

    for i in range(0, len(extraCharges)):
        if extraChargesRemarks[i] != "":
            if extraCharges[i] != "":
                if igstExtraCharges[i] == "":
                    table_rows += f"""
                        <!-- Extra Charges Row -->
                        <tr style="background-color: #f0f0f0; font-weight: bold;">
                            <td style="padding: 10px; border: 1px solid #000;"></td>
                            <td style="padding: 10px; border: 1px solid #000;"></td>
                            <td style="padding: 10px; border: 1px solid #000;"></td>
                            <td style="padding: 10px; border: 1px solid #000;"></td>
                            <td style="padding: 10px; border: 1px solid #000;">{extraChargesRemarks[i]}:</td>
                            <td style="padding: 10px; border: 1px solid #000;">{extraCharges[i]}</td>
                            <td style="padding: 10px; border: 1px solid #000;">{sgstExtraCharges[i]}</td>
                            <td style="padding: 10px; border: 1px solid #000;">{extraChargesAmount[i]}</td>
                        </tr>
                    """
                else:
                    table_rows += f"""
                        <!-- Extra Charges Row -->
                        <tr style="background-color: #f0f0f0; font-weight: bold;">
                            <td style="padding: 10px; border: 1px solid #000;"></td>
                            <td style="padding: 10px; border: 1px solid #000;"></td>
                            <td style="padding: 10px; border: 1px solid #000;"></td>
                            <td style="padding: 10px; border: 1px solid #000;"></td>
                            <td style="padding: 10px; border: 1px solid #000;">{extraChargesRemarks[i]}:</td>
                            <td style="padding: 10px; border: 1px solid #000;">{extraCharges[i]}</td>
                            <td style="padding: 10px; border: 1px solid #000;">{igstExtraCharges[i]}</td>
                            <td style="padding: 10px; border: 1px solid #000;">{extraChargesAmount[i]}</td>
                        </tr>
                    """

    table_rows += f"""
    <!-- Total Amount Row -->
        <tr style="background-color: #d6f5d6; font-weight: bold;">
            <td style="padding: 10px; border: 1px solid #000;"></td>
            <td style="padding: 10px; border: 1px solid #000;"></td>
            <td style="padding: 10px; border: 1px solid #000;"></td>
            <td style="padding: 10px; border: 1px solid #000;"></td>
            <td style="padding: 10px; border: 1px solid #000;"></td>
            <td style="padding: 10px; border: 1px solid #000;"></td>
            <td style="padding: 10px; border: 1px solid #000;">Total Amount</td>
            <td style="padding: 10px; border: 1px solid #000;">{grossTotal}</td>
        </tr>
    </table>
    """

    return table_rows


def excelStructure(
    mrid,
    mrowner,
    mrdate,
    mrdetails,
    grn,
    vendorcode,
    poduedate,
    skuData,
    uomData,
    rateData,
    qtyData,
    amountBeforeTaxData,
    sgstData,
    cgstData,
    igstData,
    amountData,
    extraCharges,
    extraChargesRemarks,
    sgstExtraCharges,
    cgstExtraCharges,
    igstExtraCharges,
    extraChargesAmount,
    grossTotal,
    mrtype,
    departmentName,
    reason,
    location,
    paymentTerms,
    prRemarks,
):
    data = [
        ["MRID", mrid, "MR Created By", mrowner, "Date", mrdate, "", ""],
        [
            "Vendor Code",
            vendorcode,
            "MR Type",
            mrtype,
            "Grn",
            grn,
            "Details",
            mrdetails,
            "PO Due Date",
            poduedate,
        ],
        [
            "Department",
            departmentName,
            "Reason",
            reason,
            "Location",
            location,
            "Payment Terms",
            paymentTerms,
        ],
        [
            "Sr.No.",
            "Item Code",
            "Unit",
            "Quantity",
            "Rate",
            "Amount Before Tax",
            "PR Remarks",
            "Tax",
            "Amount",
        ],
    ]

    for i in range(0, len(skuData)):
        pr_remark = (
            prRemarks[i].get("remarks", "-")
            if prRemarks and i < len(prRemarks) and isinstance(prRemarks[i], dict)
            else "-"
        )
        if igstData[i] == "":
            new_row = [
                i + 1,
                skuData[i],
                uomData[i],
                qtyData[i],
                rateData[i],
                amountBeforeTaxData[i],
                pr_remark,
                sgstData[i],
                amountData[i],
            ]
        else:
            new_row = [
                i + 1,
                skuData[i],
                uomData[i],
                qtyData[i],
                rateData[i],
                amountBeforeTaxData[i],
                pr_remark,
                igstData[i],
                amountData[i],
            ]
        data.append(new_row)

    for i in range(0, len(extraCharges)):
        if extraChargesRemarks[i] != "":
            if extraCharges[i] != "":
                if igstExtraCharges[i] == "":
                    data.append(
                        [
                            "",
                            "",
                            "",
                            "",
                            "",
                            extraChargesRemarks[i],
                            extraCharges[i],
                            sgstExtraCharges[i],
                            extraChargesAmount[i],
                        ]
                    )
                else:
                    data.append(
                        [
                            "",
                            "",
                            "",
                            "",
                            "",
                            extraChargesRemarks[i],
                            extraCharges[i],
                            igstExtraCharges[i],
                            extraChargesAmount[i],
                        ]
                    )

    data.append(["", "", "", "", "", "", "", "Total Amount", grossTotal])

    df = pd.DataFrame(data)
    return df


def mrsendMail(
    mrid,
    mrowner,
    mremail,
    mrdate,
    grn,
    mrdetails,
    vendorcode,
    poduedate,
    skuData,
    uomData,
    rateData,
    qtyData,
    amountBeforeTaxData,
    sgstData,
    cgstData,
    igstData,
    amountData,
    extraCharges,
    extraChargesRemarks,
    sgstExtraCharges,
    cgstExtraCharges,
    igstExtraCharges,
    extraChargesAmount,
    grossTotal,
    mrtype,
    departmentName,
    reason,
    location,
    paymentTerms,
    prRemarks,
):
    # Getting mail configs
    mail = setup_mail()

    # Getting Mail body
    mail_body = mail_structure(
        mrid,
        mrowner,
        mrdate,
        mrdetails,
        grn,
        vendorcode,
        poduedate,
        skuData,
        uomData,
        rateData,
        qtyData,
        amountBeforeTaxData,
        sgstData,
        cgstData,
        igstData,
        amountData,
        extraCharges,
        extraChargesRemarks,
        sgstExtraCharges,
        cgstExtraCharges,
        igstExtraCharges,
        extraChargesAmount,
        grossTotal,
        mrtype,
        departmentName,
        reason,
        location,
        paymentTerms,
        prRemarks,
    )

    # Getting Dataframe
    df = excelStructure(
        mrid,
        mrowner,
        mrdate,
        mrdetails,
        grn,
        vendorcode,
        poduedate,
        skuData,
        uomData,
        rateData,
        qtyData,
        amountBeforeTaxData,
        sgstData,
        cgstData,
        igstData,
        amountData,
        extraCharges,
        extraChargesRemarks,
        sgstExtraCharges,
        cgstExtraCharges,
        igstExtraCharges,
        extraChargesAmount,
        grossTotal,
        mrtype,
        departmentName,
        reason,
        location,
        paymentTerms,
        prRemarks,
    )

    # Create excel in memory
    output = BytesIO()
    with pd.ExcelWriter(output, engine="xlsxwriter") as writer:
        df.to_excel(writer, index=False, sheet_name=f"{mrid}")
    output.seek(0)

    cc_emails = os.getenv("CC")
    cc_list = (
        [email.strip() for email in cc_emails.split(",") if email.strip()]
        if cc_emails
        else []
    )
    if mremail:
        cc_list.append(mremail)
    recipients = list(filter(None, [_get_env("MAILRECIPIENT", "MAIL_RECIPIENT")]))
    msg = Message("Done", recipients=recipients, html=mail_body, cc=cc_list)
    msg.attach(
        filename=f"{mrid}.xlsx",
        content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        data=output.read(),
    )
    msg.subject = f"#MR - {mrid} - {vendorcode} - {grossTotal} - Created!!!"
    mail.send(msg)
    print(f"{mrid} - Email Sent!!!")


def send_whatsapp_failure_alert(
    mrid,
    po_number,
    action_name,
    error_reason,
    phone_number,
    vendor_name,
):
    """
    Sends an immediate failure alert email to admin/owner when WhatsApp sending fails.
    """
    try:
        import os
        from flask_mail import Message

        mail = setup_mail()
        recipient = os.getenv("MAILRECIPIENT") or os.getenv(
            "MAIL_RECIPIENT", "utsav@hairdramacompany.com"
        )
        subject = (
            f"⚠️ [ALERT] WhatsApp Delivery Failed — PO {po_number or mrid} (MR #{mrid})"
        )
        body = f"""
        <div style="font-family: Arial, sans-serif; padding: 20px; color: #1e293b; background-color: #f8fafc; border-radius: 8px;">
            <h2 style="color: #dc2626; margin-top: 0;">⚠️ WhatsApp Delivery Failed</h2>
            <p>The system failed to deliver a WhatsApp notification to the vendor.</p>
            <table style="border-collapse: collapse; width: 100%; max-width: 550px; background-color: #ffffff; border-radius: 6px; overflow: hidden; border: 1px solid #e2e8f0;">
                <tr style="background: #f1f5f9;"><td style="padding: 10px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">Action</td><td style="padding: 10px; border-bottom: 1px solid #e2e8f0;">{action_name}</td></tr>
                <tr><td style="padding: 10px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">PO Number</td><td style="padding: 10px; border-bottom: 1px solid #e2e8f0;">{po_number or 'N/A'}</td></tr>
                <tr><td style="padding: 10px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">MR ID</td><td style="padding: 10px; border-bottom: 1px solid #e2e8f0;">{mrid}</td></tr>
                <tr><td style="padding: 10px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">Vendor</td><td style="padding: 10px; border-bottom: 1px solid #e2e8f0;">{vendor_name} ({phone_number or 'No phone'})</td></tr>
                <tr style="background: #fef2f2;"><td style="padding: 10px; border-bottom: 1px solid #fecaca; font-weight: bold; color: #b91c1c;">Error / Reason</td><td style="padding: 10px; border-bottom: 1px solid #fecaca; color: #b91c1c; font-weight: 600;">{error_reason}</td></tr>
            </table>
            <p style="color: #64748b; font-size: 12px; margin-top: 15px;">Automated error notification from Hair Drama Procurement System.</p>
        </div>
        """
        msg = Message(subject=subject, recipients=[recipient], html=body)
        mail.send(msg)
        print(
            f"[AlertEmail] WhatsApp failure alert sent to {recipient} for MR {mrid} (Reason: {error_reason})"
        )
    except Exception as e:
        print(f"[AlertEmail] Failed to send alert email: {e}")


def send_vendor_coordinator_assignment_email(
    mrid,
    coordinator_name,
    coordinator_email,
    vendor_name,
    po_type,
    total_amount,
    creator_email=None,
    portal_url=None,
):
    """
    Sends an email to the assigned Vendor Coordinator immediately upon MR creation,
    notifying them to add Quality & Return Terms, Delivery Timeline, and Payment Timeline.
    """
    try:
        import os
        from flask_mail import Message

        mail = setup_mail()

        subject = (
            f"Action Required: Add Terms & Timelines for MR #{mrid} ({vendor_name})"
        )

        base_url = _get_portal_base_url(portal_url)

        mr_url = f"{base_url}/procurement/mrs/{mrid}"

        amt = float(total_amount or 0)
        body = f"""
        <div style="font-family: Arial, sans-serif; padding: 24px; color: #1e293b; background-color: #f8fafc; border-radius: 8px; line-height: 1.6;">
            <div style="background-color: #ffffff; padding: 24px; border-radius: 8px; border: 1px solid #e2e8f0; max-width: 600px; margin: 0 auto; box-shadow: 0 1px 3px rgba(0,0,0,0.05);">
                <div style="border-bottom: 2px solid #ec4899; padding-bottom: 12px; margin-bottom: 20px;">
                    <h2 style="color: #be185d; margin: 0; font-size: 20px;">Hair Drama Co. — Vendor Coordinator Action Required</h2>
                    <p style="color: #64748b; font-size: 13px; margin: 4px 0 0 0;">PO Requisition #{mrid} Assigned to You</p>
                </div>

                <p>Hello <b>{coordinator_name}</b>,</p>

                <p>A new PO Requisition has been created and requires your review to finalize timelines and quality terms:</p>

                <table style="border-collapse: collapse; width: 100%; margin: 16px 0; background-color: #fdf2f8; border-radius: 6px; overflow: hidden; border: 1px solid #fbcfe8;">
                    <tr>
                        <td style="padding: 10px 14px; font-weight: bold; width: 35%; color: #831843; border-bottom: 1px solid #fbcfe8;">MR ID:</td>
                        <td style="padding: 10px 14px; color: #1e293b; border-bottom: 1px solid #fbcfe8;">#{mrid}</td>
                    </tr>
                    <tr>
                        <td style="padding: 10px 14px; font-weight: bold; color: #831843; border-bottom: 1px solid #fbcfe8;">Vendor:</td>
                        <td style="padding: 10px 14px; color: #1e293b; border-bottom: 1px solid #fbcfe8;">{vendor_name}</td>
                    </tr>
                    <tr>
                        <td style="padding: 10px 14px; font-weight: bold; color: #831843; border-bottom: 1px solid #fbcfe8;">PO Type:</td>
                        <td style="padding: 10px 14px; color: #1e293b; border-bottom: 1px solid #fbcfe8;">{po_type}</td>
                    </tr>
                    <tr>
                        <td style="padding: 10px 14px; font-weight: bold; color: #831843;">Total Amount:</td>
                        <td style="padding: 10px 14px; color: #1e293b; font-weight: bold;">₹{amt:,.2f}</td>
                    </tr>
                </table>

                <div style="background-color: #fff1f2; border-left: 4px solid #e11d48; padding: 12px 16px; border-radius: 4px; margin: 20px 0;">
                    <p style="margin: 0; font-weight: bold; color: #9f1239; font-size: 14px;">Next Steps for Vendor Coordinator:</p>
                    <ul style="margin: 8px 0 0 0; padding-left: 20px; color: #4c0519; font-size: 13px;">
                        <li>Verify if Quality & Return Terms are required.</li>
                        <li>Add the Delivery Timeline (groups, parts, planned dates).</li>
                        <li>Add the Payment Timeline (milestones, credit terms).</li>
                    </ul>
                </div>

                <p style="text-align: center; margin: 24px 0;">
                    <a href="{mr_url}" style="display: inline-block; background-color: #be185d; color: #ffffff; padding: 12px 28px; border-radius: 6px; text-decoration: none; font-weight: bold; font-size: 14px;">
                        Review MR #{mrid} & Fill Timelines
                    </a>
                </p>

                <p style="color: #64748b; font-size: 12px; margin-top: 24px; border-top: 1px solid #e2e8f0; padding-top: 12px;">
                    This is an automated notification. PO creation will remain pending until your review is completed.
                </p>
            </div>
        </div>
        """

        recipients = [coordinator_email] if coordinator_email else []
        if not recipients:
            recipients = [
                os.getenv("MAILRECIPIENT")
                or os.getenv("MAIL_RECIPIENT", "utsav@hairdramacompany.com")
            ]

        cc_list = []
        if os.getenv("CC"):
            cc_list.extend([e.strip() for e in os.getenv("CC").split(",") if e.strip()])
        if creator_email and creator_email not in recipients:
            cc_list.append(creator_email)

        recipients = list(set(filter(None, recipients)))
        cc_list = list(set(filter(None, cc_list)))

        msg = Message(subject=subject, recipients=recipients, cc=cc_list, html=body)
        mail.send(msg)
        print(
            f"[CoordinatorEmail] ✅ Sent assignment email to {coordinator_email} for MR #{mrid}"
        )
    except Exception as e:
        print(f"[CoordinatorEmail] ❌ Failed to send assignment email: {e}")


def send_jobwork_material_issue_reminder_email(
    mrid,
    po_number,
    vendor_name,
    plans_data,
    pr_ids=None,
    location_name="Ahmedabad",
    sender_name=None,
    sender_email=None,
    owner_email=None,
    custom_note=None,
    custom_recipients=None,
    custom_cc=None,
    portal_url=None,
):
    """
    Sends an action-required email to Prahlad, Inventory, and Bhuvi (or location config)
    informing them that raw materials must be issued for the Job Work Plan before the PO can be released.
    """
    try:
        mail = setup_mail()

        is_delhi = location_name and "delhi" in str(location_name).lower()
        if is_delhi:
            loc_label = "Delhi"
            materials_person = "Pankaj"
            production_person = "Bhaskar"
            default_recipients = [
                "pankaj@hairdramacompany.com",
                "veerendra.kumar@hairdramacompany.com",
                "bhaskar@hairdramacompany.com",
            ]
        else:
            loc_label = "Ahmedabad"
            materials_person = "Prahlad"
            production_person = "Bhuvi"
            default_recipients = [
                "prahlad@hairdramacompany.com",
                "inv.ahmd@hairdramacompany.com",
                "bhuvi@hairdramacompany.com",
            ]

        recipients = custom_recipients if custom_recipients else default_recipients
        recipients = list(
            dict.fromkeys([r.strip() for r in recipients if r and "@" in r])
        )

        cc_list = ["utsav@hairdramacompany.com"]
        if os.getenv("CC"):
            cc_list.extend([e.strip() for e in os.getenv("CC").split(",") if e.strip()])
        if sender_email:
            cc_list.append(sender_email)
        if owner_email and owner_email not in recipients:
            cc_list.append(owner_email)
        if custom_cc:
            cc_list.extend(custom_cc)
        cc_list = list(
            dict.fromkeys(
                [c.strip() for c in cc_list if c and "@" in c and c not in recipients]
            )
        )

        base_url = _get_portal_base_url(portal_url)

        mr_url = f"{base_url}/procurement/mrs/{mrid}"

        # Build plan names string
        if plans_data:
            plan_names_str = ", ".join(
                [f"#{p['id']} ({p.get('plan_name') or 'Plan'})" for p in plans_data]
            )
            first_plan_id = plans_data[0]["id"]
            plan_action_url = f"{base_url}/worker-task-master/job-work-plan/{first_plan_id}?tab=raw-material"
            plan_btn_text = f"Open Job Work Plan #{first_plan_id} & Issue Materials"
        else:
            pr_str = ", #".join(map(str, pr_ids)) if pr_ids else "None"
            plan_names_str = f"Plan Pending Creation (PR #{pr_str})"
            plan_action_url = f"{base_url}/worker-task-master/job-work-plan"
            plan_btn_text = "Create / Open Job Work Plan"

        pr_ids_str = ", #".join(map(str, pr_ids)) if pr_ids else "-"

        # Build items table HTML
        item_rows = []
        if plans_data:
            for p in plans_data:
                p_name = p.get("plan_name") or f"Plan #{p['id']}"
                for it in p.get("items", []):
                    st = it.get("material_issue_status") or "Pending"
                    if st in ["Final Issued", "Final_Issued"]:
                        badge = '<span style="background-color: #d1fae5; color: #065f46; padding: 2px 8px; border-radius: 9999px; font-weight: 600; font-size: 11px;">Final Issued ✓</span>'
                    elif st == "Draft":
                        badge = '<span style="background-color: #e0e7ff; color: #3730a3; padding: 2px 8px; border-radius: 9999px; font-weight: 600; font-size: 11px;">Draft</span>'
                    else:
                        badge = '<span style="background-color: #fee2e2; color: #991b1b; padding: 2px 8px; border-radius: 9999px; font-weight: 600; font-size: 11px;">Pending Issue ⚠️</span>'

                    item_rows.append(
                        f"""
                    <tr>
                        <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0; color: #64748b;">{p_name}</td>
                        <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0; font-weight: 600; color: #0f172a;">{it.get('sku') or '-'}</td>
                        <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0; color: #334155;">{it.get('product_name') or '-'}</td>
                        <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0; text-align: right; color: #0f172a; font-weight: 600;">{it.get('qty', 0)}</td>
                        <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0; text-align: center;">{badge}</td>
                    </tr>
                    """
                    )
        item_rows_html = (
            "".join(item_rows)
            if item_rows
            else '<tr><td colspan="5" style="padding: 12px; text-align: center; color: #64748b;">No items loaded</td></tr>'
        )

        custom_note_html = ""
        if custom_note and custom_note.strip():
            custom_note_html = f"""
            <div style="background-color: #eff6ff; border-left: 4px solid #3b82f6; padding: 12px 16px; border-radius: 4px; margin: 16px 0;">
                <p style="margin: 0; font-weight: 700; color: #1e40af; font-size: 13px;">
                    Note from {sender_name or 'Procurement'}:
                </p>
                <p style="margin: 4px 0 0 0; color: #1e3a8a; font-size: 13px;">
                    {custom_note.strip()}
                </p>
            </div>
            """

        subject = f"[ACTION REQUIRED] Issue Raw Materials for Job Work Plan: {plan_names_str} | MR #{mrid} / PO: {po_number or 'Draft'}"

        html_body = f"""
        <div style="font-family: Arial, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding: 24px; color: #1e293b; background-color: #f1f5f9; line-height: 1.6;">
            <div style="background-color: #ffffff; padding: 28px; border-radius: 10px; border: 1px solid #cbd5e1; max-width: 650px; margin: 0 auto; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.07);">

                <div style="border-bottom: 2px solid #f59e0b; padding-bottom: 14px; margin-bottom: 20px;">
                    <div style="display: inline-block; background-color: #fef3c7; color: #b45309; padding: 4px 10px; border-radius: 9999px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 8px;">
                        Action Required • PO Release Blocker
                    </div>
                    <h2 style="color: #92400e; margin: 0; font-size: 21px; font-weight: 700;">
                        Hair Drama Co. — Issue Job Work Raw Material
                    </h2>
                    <p style="color: #64748b; font-size: 13px; margin: 4px 0 0 0;">
                        PO Release is pending Raw Material Issue for Job Work Plan(s)
                    </p>
                </div>

                <p style="font-size: 14px; color: #334155;">
                    Hello <b>{materials_person} (Inventory)</b> &amp; <b>{production_person} (Production)</b>,
                </p>

                <p style="font-size: 14px; color: #334155;">
                    The Purchase Order for <b>MR #{mrid}</b> ({po_number or 'Draft PO'}) with vendor <b>{vendor_name}</b> cannot be released because raw materials have not yet been marked as <b>Final Issued</b> for the linked Job Work Plan.
                </p>

                <div style="background-color: #fffbeb; border-left: 4px solid #f59e0b; padding: 12px 16px; border-radius: 4px; margin: 16px 0;">
                    <p style="margin: 0; font-weight: 700; color: #b45309; font-size: 13px;">
                        ⚠️ Action Required:
                    </p>
                    <p style="margin: 4px 0 0 0; color: #78350f; font-size: 13px;">
                        You need to issue raw materials for all items in this Job Work Plan and mark them as <b>Final Issued</b>. Once all materials are final issued, the PO can be released.
                    </p>
                </div>

                {custom_note_html}

                <table style="border-collapse: collapse; width: 100%; margin: 16px 0; background-color: #f8fafc; border-radius: 6px; overflow: hidden; border: 1px solid #e2e8f0; font-size: 13px;">
                    <tr>
                        <td style="padding: 9px 14px; font-weight: 700; width: 32%; color: #475569; border-bottom: 1px solid #e2e8f0;">MR ID:</td>
                        <td style="padding: 9px 14px; color: #0f172a; border-bottom: 1px solid #e2e8f0; font-weight: 600;">#{mrid}</td>
                    </tr>
                    <tr>
                        <td style="padding: 9px 14px; font-weight: 700; color: #475569; border-bottom: 1px solid #e2e8f0;">PO Number:</td>
                        <td style="padding: 9px 14px; color: #0f172a; border-bottom: 1px solid #e2e8f0;">{po_number or 'Pending Release'}</td>
                    </tr>
                    <tr>
                        <td style="padding: 9px 14px; font-weight: 700; color: #475569; border-bottom: 1px solid #e2e8f0;">Vendor:</td>
                        <td style="padding: 9px 14px; color: #0f172a; border-bottom: 1px solid #e2e8f0;">{vendor_name}</td>
                    </tr>
                    <tr>
                        <td style="padding: 9px 14px; font-weight: 700; color: #475569; border-bottom: 1px solid #e2e8f0;">Location:</td>
                        <td style="padding: 9px 14px; color: #0f172a; border-bottom: 1px solid #e2e8f0;">{loc_label}</td>
                    </tr>
                    <tr>
                        <td style="padding: 9px 14px; font-weight: 700; color: #475569; border-bottom: 1px solid #e2e8f0;">Job Work Plan(s):</td>
                        <td style="padding: 9px 14px; color: #0f172a; border-bottom: 1px solid #e2e8f0; font-weight: 600;">{plan_names_str}</td>
                    </tr>
                    <tr>
                        <td style="padding: 9px 14px; font-weight: 700; color: #475569;">Linked PR(s):</td>
                        <td style="padding: 9px 14px; color: #0f172a;">#{pr_ids_str}</td>
                    </tr>
                </table>

                <h4 style="color: #334155; margin: 18px 0 8px 0; font-size: 13px; text-transform: uppercase; letter-spacing: 0.05em;">
                    Job Work Line Items &amp; Material Status:
                </h4>
                <table style="border-collapse: collapse; width: 100%; margin-bottom: 20px; font-size: 12px; border: 1px solid #cbd5e1;">
                    <thead>
                        <tr style="background-color: #f1f5f9; color: #475569; text-align: left;">
                            <th style="padding: 8px 10px; border-bottom: 1px solid #cbd5e1;">Plan</th>
                            <th style="padding: 8px 10px; border-bottom: 1px solid #cbd5e1;">SKU</th>
                            <th style="padding: 8px 10px; border-bottom: 1px solid #cbd5e1;">Product Name</th>
                            <th style="padding: 8px 10px; border-bottom: 1px solid #cbd5e1; text-align: right;">Planned Qty</th>
                            <th style="padding: 8px 10px; border-bottom: 1px solid #cbd5e1; text-align: center;">Material Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        {item_rows_html}
                    </tbody>
                </table>

                <div style="text-align: center; margin: 26px 0 16px 0;">
                    <a href="{plan_action_url}" style="display: inline-block; background-color: #d97706; color: #ffffff; padding: 11px 22px; border-radius: 6px; text-decoration: none; font-weight: 700; font-size: 13px; margin: 4px;">
                        {plan_btn_text}
                    </a>
                    <a href="{mr_url}" style="display: inline-block; background-color: #334155; color: #ffffff; padding: 11px 22px; border-radius: 6px; text-decoration: none; font-weight: 700; font-size: 13px; margin: 4px;">
                        View MR #{mrid}
                    </a>
                </div>

                <p style="color: #64748b; font-size: 12px; margin-top: 24px; border-top: 1px solid #e2e8f0; padding-top: 12px;">
                    Notification triggered by <b>{sender_name or 'Procurement Operations'}</b>.
                </p>
            </div>
        </div>
        """

        msg = Message(
            subject=subject, recipients=recipients, cc=cc_list, html=html_body
        )
        mail.send(msg)
        print(
            f"[JobWorkMaterialEmail] [SUCCESS] Sent material issue reminder email to {recipients} for MR #{mrid} (CC: {cc_list})"
        )
        return {"success": True, "recipients": recipients, "cc": cc_list}
    except Exception as e:
        print(
            f"[JobWorkMaterialEmail] [ERROR] Failed to send material issue reminder email: {e}"
        )
        raise e


def send_jobwork_parcel_inward_email(gate_entry_id, user_id=None, custom_note=None):
    """
    Sends an email notification to Preksha, Bhuvi, and Utsav when a Job Work
    Gate Entry parcel identification is completed (or on manual trigger).
    Details the specific parcel's SKUs, received quantities, cumulative progress,
    and prompts Bhuvi to decide Quality Control Routing (Route to QC vs Skip QC).
    """
    try:
        from core.models.procurement.gate_entry_point import GateEntry
        from core.models.Worker.JobWorkPlan import JobWorkPlan
        from core.models.Worker.JobWorkGateReceipt import JobWorkGateReceipt
        from core.models.product.product import Product
        from core.models.user.user import User

        entry = GateEntry.query.get(gate_entry_id)
        if not entry:
            print(f"[JobWorkParcelEmail] [ERROR] Gate entry #{gate_entry_id} not found")
            return {"success": False, "message": "Gate entry not found"}

        mail = setup_mail()

        gate_entry_no = entry.gate_entry_no or f"GE-{entry.id}"
        vendor_name = entry.vendor_name or entry.parcel_name or "Vendor"
        po_number = entry.po_number or "N/A"
        bill_no = entry.bill_no or "N/A"
        packets = entry.no_of_packets or "N/A"

        # Resolved sender/checker
        checker_user = None
        if entry.physical_invoice_checked_by:
            checker_user = User.get_by_id(entry.physical_invoice_checked_by)
        elif user_id:
            checker_user = User.get_by_id(user_id)
        elif entry.updated_by:
            checker_user = User.get_by_id(entry.updated_by)

        checker_name = checker_user.name if checker_user else "Warehouse Team"
        checker_email = checker_user.email if checker_user else None

        # Resolve verified timestamp
        inward_time = (
            entry.physical_invoice_checked_at or entry.updated_at or entry.in_time
        )
        inward_time_str = (
            inward_time.strftime("%d %b %Y, %I:%M %p") if inward_time else "Just now"
        )

        # Resolve candidate Job Work Plans
        candidate_plans = []
        receipts = JobWorkGateReceipt.query.filter_by(gate_entry_id=entry.id).all()
        plan_ids = list({r.plan_id for r in receipts if r.plan_id})
        if plan_ids:
            candidate_plans = JobWorkPlan.query.filter(
                JobWorkPlan.id.in_(plan_ids)
            ).all()

        if not candidate_plans and entry.po_number:
            po_str = str(entry.po_number).strip()
            if po_str.isdigit():
                p_by_pr = JobWorkPlan.query.filter_by(pr_id=int(po_str)).first()
                if p_by_pr:
                    candidate_plans.append(p_by_pr)
                p_by_id = JobWorkPlan.query.filter_by(id=int(po_str)).first()
                if p_by_id and p_by_id not in candidate_plans:
                    candidate_plans.append(p_by_id)

            from core.models.procurement.mr import MR
            from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
            from sqlalchemy import or_, func

            mr_conditions = [func.trim(MR.po_number) == po_str]
            if po_str.isdigit():
                mr_conditions.append(MR.id == int(po_str))

            mr_matches = MR.query.filter(or_(*mr_conditions)).all()
            for mr in mr_matches:
                bifs = SkuPRBifurcation.query.filter_by(mrid=mr.id).all()
                pr_ids = [b.prid for b in bifs if b.prid]
                if pr_ids:
                    matching = JobWorkPlan.query.filter(
                        JobWorkPlan.pr_id.in_(pr_ids)
                    ).all()
                    for mp in matching:
                        if mp not in candidate_plans:
                            candidate_plans.append(mp)

        # Parse identified items
        raw_items = entry.identified_items or []
        if isinstance(raw_items, str):
            import json

            try:
                raw_items = json.loads(raw_items)
            except Exception:
                raw_items = []

        identified = [
            i for i in raw_items if isinstance(i, dict) and not i.get("__snapshot__")
        ]

        # Map plan items by SKU for fast matching
        plan_item_map = {}
        for p in candidate_plans:
            for pi in p.items:
                if pi.product and pi.product.sku:
                    plan_item_map[pi.product.sku.strip().upper()] = (p, pi)
                plan_item_map[str(pi.sku_id)] = (p, pi)

        # Build items table rows
        item_rows = []
        total_parcel_qty = 0

        for it in identified:
            sku_code = str(it.get("sku") or "").strip()
            sku_key = sku_code.upper()
            skuid_key = str(it.get("skuid") or "").strip()

            p_match, pi_match = (
                plan_item_map.get(sku_key)
                or plan_item_map.get(skuid_key)
                or (None, None)
            )

            p_name = it.get("product_name")
            if not p_name and pi_match and pi_match.product:
                p_name = pi_match.product.name
            elif not p_name and it.get("skuid"):
                try:
                    prod = Product.query.get(int(it["skuid"]))
                    if prod:
                        p_name = prod.name
                except Exception:
                    pass
            p_name = p_name or "-"

            rec_qty = float(it.get("received_qty") or it.get("qty") or 0.0)
            total_parcel_qty += rec_qty
            uom = it.get("uom") or (pi_match.uom if pi_match else "PCS")

            target_qty_str = (
                f"{float(pi_match.qty):g} {uom}"
                if pi_match and pi_match.qty is not None
                else "-"
            )
            cum_qty_str = (
                f"{float(pi_match.completed_qty):g} {uom}"
                if pi_match and pi_match.completed_qty is not None
                else f"{rec_qty:g} {uom}"
            )

            bal_str = "-"
            if pi_match and pi_match.qty is not None:
                bal = max(
                    0.0, float(pi_match.qty) - float(pi_match.completed_qty or 0.0)
                )
                if bal == 0:
                    bal_str = '<span style="color: #059669; font-weight: 700;">Fulfilled &#10003;</span>'
                else:
                    bal_str = f'<span style="color: #d97706; font-weight: 600;">{bal:g} {uom}</span>'

            item_rows.append(
                f"""
            <tr>
                <td style="padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-weight: 700; color: #0f172a; font-family: monospace;">{sku_code or '-'}</td>
                <td style="padding: 10px 12px; border-bottom: 1px solid #e2e8f0; color: #334155;">{p_name}</td>
                <td style="padding: 10px 12px; border-bottom: 1px solid #e2e8f0; text-align: right; color: #0f172a; font-weight: 700; background-color: #f0fdf4;">{rec_qty:g} {uom}</td>
                <td style="padding: 10px 12px; border-bottom: 1px solid #e2e8f0; text-align: right; color: #64748b;">{target_qty_str}</td>
                <td style="padding: 10px 12px; border-bottom: 1px solid #e2e8f0; text-align: right; color: #0f172a; font-weight: 600;">{cum_qty_str}</td>
                <td style="padding: 10px 12px; border-bottom: 1px solid #e2e8f0; text-align: center;">{bal_str}</td>
            </tr>
            """
            )

        item_rows_html = (
            "".join(item_rows)
            if item_rows
            else '<tr><td colspan="6" style="padding: 14px; text-align: center; color: #64748b;">No identified items found</td></tr>'
        )

        base_url = (
            os.getenv("FRONTEND_URL")
            or os.getenv("APP_BASE_URL")
            or "https://procure.hairdrama.in"
        ).rstrip("/")
        if not base_url or "localhost" in base_url or "127.0.0.1" in base_url:
            base_url = "https://procure.hairdrama.in"

        first_plan = candidate_plans[0] if candidate_plans else None
        plan_names_str = (
            ", ".join([f"#{p.id} ({p.plan_name or 'Plan'})" for p in candidate_plans])
            if candidate_plans
            else "Unlinked Plan"
        )
        plan_url = (
            f"{base_url}/worker-task-master/job-work-plan/{first_plan.id}"
            if first_plan
            else f"{base_url}/worker-task-master/job-work-plan"
        )
        gate_entry_url = f"{base_url}/procurement/process"

        # Action Required / Status banner for Bhuvi, Preksha & Inventory Team
        mat_label = str(entry.material_type or "3: Job Work FG")
        if entry.is_qc_required is True:
            routing_status_badge = f'<span style="background-color: #dcfce7; color: #166534; padding: 3px 10px; border-radius: 9999px; font-weight: 700; font-size: 11px;">{mat_label} &bull; Routed to QC</span>'
            status_box_html = f"""
                <div style="background-color: #f0fdf4; border: 1px solid #bbf7d0; border-left: 5px solid #16a34a; padding: 14px 16px; border-radius: 6px; margin: 18px 0;">
                    <h4 style="margin: 0 0 6px 0; color: #15803d; font-size: 14px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.03em;">
                        &#10003; [ROUTED TO QC] &bull; {mat_label}
                    </h4>
                    <p style="margin: 0; color: #166534; font-size: 13px; line-height: 1.5;">
                        This parcel has completed physical identification, been classified as <b>{mat_label}</b>, and automatically routed to the <b>QC Pending Tab</b> for inspection.
                    </p>
                </div>
            """
        elif entry.is_qc_required is False:
            routing_status_badge = f'<span style="background-color: #d1fae5; color: #065f46; padding: 3px 10px; border-radius: 9999px; font-weight: 700; font-size: 11px;">{mat_label} &bull; QC Skipped</span>'
            status_box_html = f"""
                <div style="background-color: #f0f9ff; border: 1px solid #bae6fd; border-left: 5px solid #0284c7; padding: 14px 16px; border-radius: 6px; margin: 18px 0;">
                    <h4 style="margin: 0 0 6px 0; color: #0369a1; font-size: 14px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.03em;">
                        [QC SKIPPED] &bull; {mat_label}
                    </h4>
                    <p style="margin: 0; color: #075985; font-size: 13px; line-height: 1.5;">
                        This parcel has bypassed QC and moved directly to Purchase Booking / Receipt Approval.
                    </p>
                </div>
            """
        else:
            routing_status_badge = '<span style="background-color: #fee2e2; color: #991b1b; padding: 3px 10px; border-radius: 9999px; font-weight: 700; font-size: 11px;">Current: Pending QC Routing Decision</span>'
            status_box_html = f"""
                <div style="background-color: #fefce8; border: 1px solid #fef08a; border-left: 5px solid #eab308; padding: 14px 16px; border-radius: 6px; margin: 18px 0;">
                    <h4 style="margin: 0 0 6px 0; color: #854d0e; font-size: 14px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.03em;">
                        [ACTION REQUIRED] {action_names} - QC vs Skip Decision
                    </h4>
                    <p style="margin: 0; color: #713f12; font-size: 13px; line-height: 1.5;">
                        Since multiple parcels / gate entries arrive for the same vendor and PO, please review this specific parcel's items and select the <b>Quality Control Routing</b>:
                    </p>
                    <ul style="margin: 6px 0 0 0; padding-left: 20px; color: #713f12; font-size: 13px;">
                        <li><b>Route to QC</b> &mdash; if this batch requires physical QC inspection before acceptance.</li>
                        <li><b>Skip QC</b> &mdash; if pre-approved and can bypass QC directly to Purchase Booking.</li>
                        <li><b>Material Classification</b> &mdash; set Job Work FG (Vinculum Stock) vs Job Work SFG (Production Floor).</li>
                    </ul>
                </div>
            """

        # Determine location (from GateEntry or candidate plan)
        entry_location = (
            entry.location or (first_plan.location if first_plan else "") or "Ahmedabad"
        ).strip()
        is_delhi = "delhi" in entry_location.lower()

        if is_delhi:
            recipients = [
                "veerendra.kumar@hairdramacompany.com",
                "bhaskar@hairdramacompany.com",
                "utsav@hairdramacompany.com",
            ]
            action_names = "Veerendra & Bhaskar"
            greeting_names = "Veerendra &amp; Bhaskar"
            loc_label = "Delhi"
        else:
            recipients = [
                "preksha@hairdramacompany.com",
                "bhuvi@hairdramacompany.com",
                "utsav@hairdramacompany.com",
                "inv.ahmd@hairdramacompany.com",
            ]
            action_names = "Preksha, Bhuvi & Inventory Team"
            greeting_names = "Preksha, Bhuvi, Utsav &amp; Inventory Team"
            loc_label = "Ahmedabad"

        cc_list = []
        if checker_email and checker_email.strip() and checker_email not in recipients:
            cc_list.append(checker_email.strip())

        subject = f"[{loc_label} Job Work Inward] Parcel Identified: GE #{gate_entry_no} | Vendor: {vendor_name} | PO: {po_number}"

        html_body = f"""
        <div style="font-family: Arial, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding: 24px; color: #1e293b; background-color: #f8fafc; line-height: 1.6;">
            <div style="background-color: #ffffff; padding: 28px; border-radius: 12px; border: 1px solid #e2e8f0; max-width: 700px; margin: 0 auto; box-shadow: 0 4px 10px -2px rgba(0,0,0,0.06);">

                <!-- Header Banner -->
                <div style="border-bottom: 2px solid #6366f1; padding-bottom: 16px; margin-bottom: 20px;">
                    <div style="margin-bottom: 8px;">
                        <span style="display: inline-block; background-color: #e0e7ff; color: #3730a3; padding: 4px 12px; border-radius: 9999px; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; margin-right: 8px;">
                            {loc_label} Job Work Inward &bull; Parcel Identification Complete
                        </span>
                        {routing_status_badge}
                    </div>
                    <h2 style="color: #1e1b4b; margin: 6px 0 2px 0; font-size: 22px; font-weight: 800;">
                        Hair Drama Co. - Job Work Parcel Arrived ({loc_label})
                    </h2>
                    <p style="color: #64748b; font-size: 13px; margin: 0;">
                        Gate Entry <b>#{gate_entry_no}</b> verified at gate for vendor <b>{vendor_name}</b>
                    </p>
                </div>

                <p style="font-size: 14px; color: #334155; margin-bottom: 14px;">
                    Hello <b>{greeting_names}</b>,
                </p>

                <p style="font-size: 14px; color: #334155; margin-bottom: 16px;">
                    A parcel has just arrived and completed <b>Physical Parcel Identification</b> at the {loc_label} factory gate for Job Work vendor <b>{vendor_name}</b> under PO <b>{po_number}</b>.
                </p>

                <!-- Status / Action Box -->
                {status_box_html}

                <!-- Shipment Metadata Card -->
                <table style="border-collapse: collapse; width: 100%; margin: 16px 0; background-color: #f8fafc; border-radius: 8px; overflow: hidden; border: 1px solid #e2e8f0; font-size: 13px;">
                    <tr>
                        <td style="padding: 8px 14px; font-weight: 700; width: 32%; color: #475569; border-bottom: 1px solid #e2e8f0;">Gate Entry:</td>
                        <td style="padding: 8px 14px; color: #0f172a; border-bottom: 1px solid #e2e8f0; font-weight: 700;">#{gate_entry_no} (ID: {entry.id})</td>
                    </tr>
                    <tr>
                        <td style="padding: 8px 14px; font-weight: 700; color: #475569; border-bottom: 1px solid #e2e8f0;">Location:</td>
                        <td style="padding: 8px 14px; color: #0f172a; border-bottom: 1px solid #e2e8f0; font-weight: 600;">{loc_label}</td>
                    </tr>
                    <tr>
                        <td style="padding: 8px 14px; font-weight: 700; color: #475569; border-bottom: 1px solid #e2e8f0;">PO / Reference:</td>
                        <td style="padding: 8px 14px; color: #0f172a; border-bottom: 1px solid #e2e8f0; font-weight: 600;">{po_number}</td>
                    </tr>
                    <tr>
                        <td style="padding: 8px 14px; font-weight: 700; color: #475569; border-bottom: 1px solid #e2e8f0;">Vendor / Parcel:</td>
                        <td style="padding: 8px 14px; color: #0f172a; border-bottom: 1px solid #e2e8f0;">{vendor_name}</td>
                    </tr>
                    <tr>
                        <td style="padding: 8px 14px; font-weight: 700; color: #475569; border-bottom: 1px solid #e2e8f0;">Bill / Challan No:</td>
                        <td style="padding: 8px 14px; color: #0f172a; border-bottom: 1px solid #e2e8f0;">{bill_no} (Packets: {packets})</td>
                    </tr>
                    <tr>
                        <td style="padding: 8px 14px; font-weight: 700; color: #475569; border-bottom: 1px solid #e2e8f0;">Job Work Plan(s):</td>
                        <td style="padding: 8px 14px; color: #0f172a; border-bottom: 1px solid #e2e8f0; font-weight: 700; color: #4338ca;">{plan_names_str}</td>
                    </tr>
                    <tr>
                        <td style="padding: 8px 14px; font-weight: 700; color: #475569;">Verified At:</td>
                        <td style="padding: 8px 14px; color: #0f172a;">{inward_time_str} by <b>{checker_name}</b></td>
                    </tr>
                </table>

                <!-- Line Items Table -->
                <h4 style="color: #334155; margin: 20px 0 8px 0; font-size: 13px; text-transform: uppercase; letter-spacing: 0.05em; font-weight: 800;">
                    SKUs Inwarded in THIS Gate Entry (Total: {total_parcel_qty:g} Units):
                </h4>
                <table style="border-collapse: collapse; width: 100%; margin-bottom: 22px; font-size: 12px; border: 1px solid #cbd5e1; border-radius: 6px; overflow: hidden;">
                    <thead>
                        <tr style="background-color: #f1f5f9; color: #475569; text-align: left;">
                            <th style="padding: 9px 12px; border-bottom: 1px solid #cbd5e1;">SKU</th>
                            <th style="padding: 9px 12px; border-bottom: 1px solid #cbd5e1;">Product Name</th>
                            <th style="padding: 9px 12px; border-bottom: 1px solid #cbd5e1; text-align: right; background-color: #dcfce7; color: #166534;">This Parcel</th>
                            <th style="padding: 9px 12px; border-bottom: 1px solid #cbd5e1; text-align: right;">Target Qty</th>
                            <th style="padding: 9px 12px; border-bottom: 1px solid #cbd5e1; text-align: right;">Total Inwarded</th>
                            <th style="padding: 9px 12px; border-bottom: 1px solid #cbd5e1; text-align: center;">Balance</th>
                        </tr>
                    </thead>
                    <tbody>
                        {item_rows_html}
                    </tbody>
                </table>

                <!-- Action Button -->
                <div style="text-align: center; margin: 26px 0 16px 0;">
                    <a href="{plan_url}" style="display: inline-block; background-color: #4f46e5; color: #ffffff; padding: 12px 26px; border-radius: 8px; text-decoration: none; font-weight: 800; font-size: 14px; margin: 4px; box-shadow: 0 2px 4px rgba(79, 70, 229, 0.3);">
                        Open Job Work Plan (Decide QC or Skip QC) &rarr;
                    </a>
                    <a href="{gate_entry_url}" style="display: inline-block; background-color: #334155; color: #ffffff; padding: 12px 20px; border-radius: 8px; text-decoration: none; font-weight: 700; font-size: 13px; margin: 4px;">
                        View Gate Entries
                    </a>
                </div>

                <p style="color: #64748b; font-size: 12px; margin-top: 24px; border-top: 1px solid #e2e8f0; padding-top: 12px;">
                    Notification triggered automatically upon Gate Entry Parcel Identification by <b>{checker_name}</b>.
                </p>
            </div>
        </div>
        """

        default_sender = _get_env(
            "MAILDEFAULTSENDER",
            "MAIL_DEFAULT_SENDER",
            "MAILUSERNAME",
            "MAIL_USERNAME",
            default="procurement@hairdramacompany.com",
        )
        msg = Message(
            subject=subject,
            sender=default_sender,
            recipients=recipients,
            cc=cc_list,
            html=html_body,
        )
        mail.send(msg)
        print(
            f"[JobWorkParcelEmail] [SUCCESS] Sent parcel inward email to {recipients} for GE #{gate_entry_no} (Plan: {plan_names_str})"
        )
        return {
            "success": True,
            "recipients": recipients,
            "cc": cc_list,
            "gate_entry_no": gate_entry_no,
            "plan_names": plan_names_str,
        }
    except Exception as e:
        print(
            f"[JobWorkParcelEmail] [ERROR] Failed to send parcel inward email for GE #{gate_entry_id}: {e}"
        )
        raise e

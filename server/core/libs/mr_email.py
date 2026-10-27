from flask import current_app, send_file
from flask_mail import Mail, Message
import os
from io import BytesIO
import pandas as pd


def setup_mail():
    current_app.config["MAIL_SERVER"] = "smtp.gmail.com"
    current_app.config["MAIL_PORT"] = os.getenv("MAIL_PORT")
    current_app.config["MAIL_USE_TLS"] = False
    current_app.config["MAIL_USE_SSL"] = True
    current_app.config["MAIL_USERNAME"] = os.getenv("MAIL_USERNAME")
    current_app.config["MAIL_PASSWORD"] = os.getenv("MAIL_PASSWORD")
    current_app.config["MAIL_DEFAULT_SENDER"] = os.getenv("MAIL_DEFAULT_SENDER")
    current_app.config["MAIL_DEBUG"] = False
    mail = Mail(current_app)
    return mail


def po_approval_mail(mrid, po_number, mremail, vendor_code):
    mail = setup_mail()

    mail_body = f"""
    <h2> MR with Number {mrid} and PO Number {po_number} with Vendor {vendor_code} has been Approved. </h2>
    """

    cc_emails = os.getenv("CC")
    cc_list = [email.strip() for email in cc_emails.split(",")] if cc_emails else []
    cc_list.append(mremail)
    msg = Message(
        "Done", recipients=[os.getenv("MAIL_RECIPIENT")], html=mail_body, cc=cc_list
    )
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
    recipients = [os.getenv("MAIL_RECIPIENT")]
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
        print(f"[PO Release Email] 📤 Dispatching official vendor PO email to {vendor_email} (Quality Terms: {'INCLUDED' if quality_terms_link else 'NONE'})...")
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
            print(f"[PO Release Email] ❌ Failed to send Official Vendor PO Release mail: {e}")
    else:
        print(f"[PO Release Email] ⚠️ Vendor email SKIPPED for MR {mrid}: No vendor_email address on record for '{vendor_code}'!")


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
    recipients = list(filter(None, [os.getenv("MAIL_RECIPIENT")]))
    cc_list = list(filter(None, [
        e.strip() for e in (os.getenv("CC") or "").split(",") if e.strip()
    ] + [mremail]))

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
        print(f"[AcceptedTermsEmail] [WARN] No vendor email for MR {mrid} - skipping vendor send")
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
    cc_list = [email.strip() for email in cc_emails.split(",")] if cc_emails else []
    cc_list.append(mremail)
    msg = Message(
        "Done", recipients=[os.getenv("MAIL_RECIPIENT")], html=mail_body, cc=cc_list
    )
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
        recipient = os.getenv("MAIL_RECIPIENT", "utsav@hairdramacompany.com")
        subject = f"⚠️ [ALERT] WhatsApp Delivery Failed — PO {po_number or mrid} (MR #{mrid})"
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
        print(f"[AlertEmail] WhatsApp failure alert sent to {recipient} for MR {mrid} (Reason: {error_reason})")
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

        subject = f"Action Required: Add Terms & Timelines for MR #{mrid} ({vendor_name})"

        base_url = (
            portal_url
            or os.getenv("PORTAL_URL")
            or os.getenv("FRONTEND_URL")
            or os.getenv("APP_BASE_URL")
            or "https://procure.hairdrama.in"
        ).rstrip("/")

        # Ensure emails never contain localhost or 127.0.0.1
        if not base_url or "localhost" in base_url or "127.0.0.1" in base_url:
            base_url = "https://procure.hairdrama.in"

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
            recipients = [os.getenv("MAIL_RECIPIENT", "utsav@hairdramacompany.com")]

        cc_list = []
        if os.getenv("CC"):
            cc_list.extend([e.strip() for e in os.getenv("CC").split(",") if e.strip()])
        if creator_email and creator_email not in recipients:
            cc_list.append(creator_email)

        recipients = list(set(filter(None, recipients)))
        cc_list = list(set(filter(None, cc_list)))

        msg = Message(subject=subject, recipients=recipients, cc=cc_list, html=body)
        mail.send(msg)
        print(f"[CoordinatorEmail] ✅ Sent assignment email to {coordinator_email} for MR #{mrid}")
    except Exception as e:
        print(f"[CoordinatorEmail] ❌ Failed to send assignment email: {e}")

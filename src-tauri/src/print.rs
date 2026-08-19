//! Raw ESC/POS thermal printing over the Windows spooler.
//! On non-Windows targets the functions are stubs that report they are unsupported.

#[cfg(target_os = "windows")]
mod win_print {
    use std::ptr;

    #[repr(C)]
    struct DOC_INFO_1W {
        p_doc_name: *const u16,
        p_output_file: *const u16,
        p_data_type: *const u16,
    }

    #[link(name = "winspool")]
    extern "system" {
        fn OpenPrinterW(
            pPrinterName: *const u16,
            phPrinter: *mut isize,
            pDefault: *const std::ffi::c_void,
        ) -> i32;
        fn ClosePrinter(hPrinter: isize) -> i32;
        fn StartDocPrinterW(hPrinter: isize, Level: u32, pDocInfo: *const DOC_INFO_1W) -> u32;
        fn EndDocPrinter(hPrinter: isize) -> i32;
        fn StartPagePrinter(hPrinter: isize) -> i32;
        fn EndPagePrinter(hPrinter: isize) -> i32;
        fn WritePrinter(
            hPrinter: isize,
            pBuf: *const std::ffi::c_void,
            cbBuf: u32,
            pcWritten: *mut u32,
        ) -> i32;
    }

    pub fn print_raw(printer_name: &str, data: &[u8]) -> Result<(), String> {
        let mut printer_handle: isize = 0;
        let printer_name_wide: Vec<u16> = printer_name.encode_utf16().chain(Some(0)).collect();

        unsafe {
            if OpenPrinterW(printer_name_wide.as_ptr(), &mut printer_handle, ptr::null()) == 0 {
                return Err(format!("فشل فتح الطابعة: {}", printer_name));
            }
        }

        let doc_name: Vec<u16> = "POS Receipt".encode_utf16().chain(Some(0)).collect();
        let data_type: Vec<u16> = "RAW".encode_utf16().chain(Some(0)).collect();

        let doc_info = DOC_INFO_1W {
            p_doc_name: doc_name.as_ptr(),
            p_output_file: ptr::null(),
            p_data_type: data_type.as_ptr(),
        };

        unsafe {
            let job_id = StartDocPrinterW(printer_handle, 1, &doc_info);
            if job_id == 0 {
                ClosePrinter(printer_handle);
                return Err("فشل بدء مهمة الطباعة".to_string());
            }

            if StartPagePrinter(printer_handle) == 0 {
                EndDocPrinter(printer_handle);
                ClosePrinter(printer_handle);
                return Err("فشل بدء الصفحة للطباعة".to_string());
            }

            let mut written: u32 = 0;
            let write_result = WritePrinter(
                printer_handle,
                data.as_ptr() as *const std::ffi::c_void,
                data.len() as u32,
                &mut written,
            );

            EndPagePrinter(printer_handle);
            EndDocPrinter(printer_handle);
            ClosePrinter(printer_handle);

            if write_result == 0 {
                return Err("فشل كتابة البيانات إلى الطابعة".to_string());
            }
        }

        Ok(())
    }
}

#[cfg(not(target_os = "windows"))]
mod win_print {
    pub fn print_raw(_printer_name: &str, _data: &[u8]) -> Result<(), String> {
        Err("الطباعة المباشرة مدعومة فقط على نظام التشغيل Windows حالياً".to_string())
    }
}

/// Render a receipt (plain text with '\n' lines) to a monochrome bitmap and
/// send it to the printer as an ESC/POS raster image (GS v 0). This is how we
/// print Arabic: cheap thermal printers can't shape/connect Arabic in text
/// mode, but every ESC/POS printer prints a bitmap identically. An empty
/// printer name is a successful no-op (headless mode).
pub fn print_image(printer_name: &str, content: &str) -> Result<String, String> {
    if printer_name.trim().is_empty() {
        return Ok("تم التخطي: لم يتم تحديد اسم طابعة".to_string());
    }

    let (w, h, bits) = crate::raster::render_receipt(content);
    let payload = crate::raster::escpos_raster(w, h, &bits);

    match win_print::print_raw(printer_name, &payload) {
        Ok(_) => Ok(format!("تم إرسال الطباعة بنجاح إلى الطابعة: {}", printer_name)),
        Err(e) => Err(e),
    }
}

/// Send raw byte slice directly to a named Windows printer (e.g. for ESC/POS raster images).
pub fn print_bytes(printer_name: &str, data: &[u8]) -> Result<String, String> {
    if printer_name.trim().is_empty() {
        return Ok("تم التخطي: لم يتم تحديد اسم طابعة".to_string());
    }
    match win_print::print_raw(printer_name, data) {
        Ok(_) => Ok(format!("تم إرسال البيانات بنجاح إلى الطابعة: {}", printer_name)),
        Err(e) => Err(e),
    }
}


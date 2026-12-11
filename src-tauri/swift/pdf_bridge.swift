import Foundation
import CoreGraphics
import ImageIO
import PDFKit
import AppKit

private struct PdfPageDim: Encodable {
    let w: Double
    let h: Double
}

private struct PdfOutlineEntry: Encodable {
    let title: String
    let page: Int
    let depth: Int
}

private struct PdfInspectPayload: Encodable {
    let pageCount: Int
    let title: String
    let pages: [PdfPageDim]
    let outline: [PdfOutlineEntry]
}

private func collectOutline(
    _ node: PDFOutline,
    doc: PDFDocument,
    depth: Int,
    out: inout [PdfOutlineEntry]
) {
    if out.count >= 400 || depth > 5 { return }
    let count = node.numberOfChildren
    for i in 0..<count {
        if out.count >= 400 { return }
        guard let child = node.child(at: i) else { continue }
        let label = (child.label ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        var pageNum = 0
        if let dest = child.destination, let page = dest.page {
            let idx = doc.index(for: page)
            if idx != NSNotFound && idx >= 0 {
                pageNum = idx + 1
            }
        } else if let action = child.action as? PDFActionGoTo, let page = action.destination.page {
            let idx = doc.index(for: page)
            if idx != NSNotFound && idx >= 0 {
                pageNum = idx + 1
            }
        }
        if !label.isEmpty && pageNum > 0 {
            out.append(PdfOutlineEntry(title: label, page: pageNum, depth: depth))
        }
        if child.numberOfChildren > 0 {
            collectOutline(child, doc: doc, depth: depth + 1, out: &out)
        }
    }
}

@_cdecl("racoon_pdf_inspect")
public func racoon_pdf_inspect(
    _ dataPtr: UnsafePointer<UInt8>?,
    _ dataLen: Int
) -> UnsafeMutablePointer<CChar>? {
    guard let ptr = dataPtr, dataLen > 0 else { return nil }
    return autoreleasepool {
        let data = Data(bytesNoCopy: UnsafeMutableRawPointer(mutating: ptr), count: dataLen, deallocator: .none)
        guard let doc = PDFDocument(data: data) else { return nil }
        let count = doc.pageCount
        var pages: [PdfPageDim] = []
        pages.reserveCapacity(count)
        for i in 0..<count {
            if let page = doc.page(at: i) {
                let bounds = page.bounds(for: .cropBox)
                let rot = ((page.rotation % 360) + 360) % 360
                let w = (rot == 90 || rot == 270) ? Double(bounds.height) : Double(bounds.width)
                let h = (rot == 90 || rot == 270) ? Double(bounds.width) : Double(bounds.height)
                pages.append(PdfPageDim(w: max(1.0, w), h: max(1.0, h)))
            } else {
                pages.append(PdfPageDim(w: 595.0, h: 842.0))
            }
        }

        var outline: [PdfOutlineEntry] = []
        if let root = doc.outlineRoot {
            collectOutline(root, doc: doc, depth: 0, out: &outline)
        }

        let attrs = doc.documentAttributes
        let docTitle = (attrs?[PDFDocumentAttribute.titleAttribute] as? String)?
            .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""

        let payload = PdfInspectPayload(
            pageCount: count,
            title: docTitle,
            pages: pages,
            outline: outline
        )
        guard let encoded = try? JSONEncoder().encode(payload),
              let jsonStr = String(data: encoded, encoding: .utf8) else {
            return nil
        }
        return strdup(jsonStr)
    }
}

@_cdecl("racoon_pdf_render_page")
public func racoon_pdf_render_page(
    _ dataPtr: UnsafePointer<UInt8>?,
    _ dataLen: Int,
    _ pageIndex: Int32,
    _ targetWidthPx: Int32,
    _ outLen: UnsafeMutablePointer<Int>?
) -> UnsafeMutablePointer<UInt8>? {
    guard let ptr = dataPtr, dataLen > 0, let outLenPtr = outLen else { return nil }
    outLenPtr.pointee = 0

    return autoreleasepool {
        let data = Data(bytesNoCopy: UnsafeMutableRawPointer(mutating: ptr), count: dataLen, deallocator: .none)
        guard let doc = PDFDocument(data: data) else { return nil }
        let idx = Int(pageIndex)
        guard idx >= 0 && idx < doc.pageCount, let page = doc.page(at: idx) else { return nil }

        let bounds = page.bounds(for: .cropBox)
        let rot = ((page.rotation % 360) + 360) % 360
        let pageW = (rot == 90 || rot == 270) ? bounds.height : bounds.width
        let pageH = (rot == 90 || rot == 270) ? bounds.width : bounds.height
        guard pageW > 0.5 && pageH > 0.5 else { return nil }

        let clampedW = max(120, min(2600, Int(targetWidthPx)))
        let scale = CGFloat(clampedW) / pageW
        let pixelW = max(1, Int(round(pageW * scale)))
        let pixelH = max(1, min(6000, Int(round(pageH * scale))))

        let colorSpace = CGColorSpaceCreateDeviceRGB()
        let bitmapInfo = CGBitmapInfo.byteOrder32Little.rawValue | CGImageAlphaInfo.premultipliedFirst.rawValue
        guard let ctx = CGContext(
            data: nil,
            width: pixelW,
            height: pixelH,
            bitsPerComponent: 8,
            bytesPerRow: 0,
            space: colorSpace,
            bitmapInfo: bitmapInfo
        ) else {
            return nil
        }

        // Crisp white paper background
        ctx.setFillColor(CGColor(red: 1.0, green: 1.0, blue: 1.0, alpha: 1.0))
        ctx.fill(CGRect(x: 0, y: 0, width: pixelW, height: pixelH))
        ctx.interpolationQuality = .high
        ctx.setShouldAntialias(true)
        ctx.setAllowsAntialiasing(true)
        ctx.setShouldSmoothFonts(true)

        // Apply PDFKit's exact rotation & cropBox transform scaled to target pixel dimensions
        ctx.saveGState()
        let sx = CGFloat(pixelW) / pageW
        let sy = CGFloat(pixelH) / pageH
        ctx.scaleBy(x: sx, y: sy)
        let transform = page.transform(for: .cropBox)
        ctx.concatenate(transform)
        page.draw(with: .cropBox, to: ctx)
        ctx.restoreGState()

        guard let cgImage = ctx.makeImage() else { return nil }

        let jpegData = NSMutableData()
        guard let dest = CGImageDestinationCreateWithData(
            jpegData as CFMutableData,
            "public.jpeg" as CFString,
            1,
            nil
        ) else {
            return nil
        }
        let options: [CFString: Any] = [
            kCGImageDestinationLossyCompressionQuality: 0.86 as CFNumber
        ]
        CGImageDestinationAddImage(dest, cgImage, options as CFDictionary)
        guard CGImageDestinationFinalize(dest) else { return nil }

        let byteCount = jpegData.length
        guard byteCount > 0 else { return nil }
        guard let buf = malloc(byteCount)?.assumingMemoryBound(to: UInt8.self) else { return nil }
        memcpy(buf, jpegData.bytes, byteCount)
        outLenPtr.pointee = byteCount
        return buf
    }
}

@_cdecl("racoon_pdf_free_cstr")
public func racoon_pdf_free_cstr(_ ptr: UnsafeMutablePointer<CChar>?) {
    if let p = ptr {
        free(p)
    }
}

@_cdecl("racoon_pdf_free_bytes")
public func racoon_pdf_free_bytes(_ ptr: UnsafeMutablePointer<UInt8>?) {
    if let p = ptr {
        free(p)
    }
}

// macOS built-in PDFKit/CoreGraphics read-only rendering of owned Chrome test PDFs.
// No external service, printer, package or OS trust-store change.
import Foundation
import PDFKit
import AppKit
import Vision
guard CommandLine.arguments.count == 2 else { fatalError("PDF_TEST_ARGUMENT") }
let path = CommandLine.arguments[1]
guard path.contains("outfoot-m06b-print-"), path.hasSuffix(".pdf"), let doc = PDFDocument(url: URL(fileURLWithPath:path)) else { fatalError("PDF_TEST_INPUT") }
let stem = String(path.dropLast(4))
var pages: [[String:Any]] = []
for i in 0..<doc.pageCount {
    guard let page = doc.page(at:i), let ref = page.pageRef else { fatalError("PDF_TEST_PAGE") }
    let rect = page.bounds(for:.mediaBox), scale = 1.5
    guard let ctx = CGContext(data:nil,width:Int(rect.width*scale),height:Int(rect.height*scale),bitsPerComponent:8,bytesPerRow:0,space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue) else { fatalError("PDF_TEST_RENDER") }
    ctx.setFillColor(CGColor(red:1,green:1,blue:1,alpha:1));ctx.fill(CGRect(x:0,y:0,width:rect.width*scale,height:rect.height*scale));ctx.scaleBy(x:scale,y:scale);ctx.drawPDFPage(ref)
    guard let image = ctx.makeImage(),let png=NSBitmapImageRep(cgImage:image).representation(using:.png,properties:[:]) else { fatalError("PDF_TEST_PNG") }
    try png.write(to:URL(fileURLWithPath:stem+"-page-\(i+1).png"))
    // PDFKit text order splits some Korean font runs; local Vision OCR supplements
    // text checks. Rendered pages still require visual review (OCR is not proof).
    let request=VNRecognizeTextRequest();request.recognitionLevel = .accurate;request.recognitionLanguages=["ko-KR","en-US"]
    try VNImageRequestHandler(cgImage:image).perform([request])
    let ocr=(request.results ?? []).compactMap{$0.topCandidates(1).first?.string}.joined(separator:"\n")
    pages.append(["page":i+1,"text":page.string ?? "","ocr":ocr,"width":rect.width,"height":rect.height])
}
try JSONSerialization.data(withJSONObject:pages,options:[.prettyPrinted,.sortedKeys]).write(to:URL(fileURLWithPath:stem+"-pages.json"))
print("RENDERED pages=\(doc.pageCount)")

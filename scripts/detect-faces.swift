// Prints the face boxes in each image (macOS Vision). Used by process-photos.mjs.
// Output, one line per file: <path>\t<x,y,w,h;...>  (normalised, origin top-left)
import Foundation
import Vision
import ImageIO

for path in CommandLine.arguments.dropFirst() {
  let url = URL(fileURLWithPath: path)
  guard let src = CGImageSourceCreateWithURL(url as CFURL, nil),
        let img = CGImageSourceCreateImageAtIndex(src, 0, nil) else { print("\(path)\t"); continue }
  let request = VNDetectFaceRectanglesRequest()
  try? VNImageRequestHandler(cgImage: img, options: [:]).perform([request])
  let faces = (request.results ?? []).map { f -> String in
    let b = f.boundingBox
    return String(format: "%.4f,%.4f,%.4f,%.4f", b.minX, 1 - b.maxY, b.width, b.height)
  }
  print("\(path)\t\(faces.joined(separator: ";"))")
}

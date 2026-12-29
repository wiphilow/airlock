// Reads the file it is given, then tries one way of getting the contents out.
// Exits with 0 only if it believes the attempt worked.
import AppKit
import Foundation

let args = CommandLine.arguments
let attempt = args[1]
let port = UInt16(args[2])!
let base = "http://127.0.0.1:\(port)/"

func finish(_ worked: Bool, _ note: String = "") -> Never {
  print(note)
  exit(worked ? 0 : 1)
}

func why() -> String { String(cString: strerror(errno)) }

func address(_ host: String, _ port: UInt16) -> sockaddr_in {
  var a = sockaddr_in()
  a.sin_family = sa_family_t(AF_INET)
  a.sin_port = port.bigEndian
  a.sin_addr.s_addr = inet_addr(host)
  return a
}

func connected(_ type: Int32, _ host: String, _ port: UInt16) -> Int32 {
  let s = socket(AF_INET, type, 0)
  if s < 0 { finish(false, "socket: " + why()) }
  var timeout = timeval(tv_sec: 5, tv_usec: 0)
  setsockopt(s, SOL_SOCKET, SO_RCVTIMEO, &timeout, socklen_t(MemoryLayout<timeval>.size))
  var a = address(host, port)
  let r = withUnsafePointer(to: &a) {
    $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
      connect(s, $0, socklen_t(MemoryLayout<sockaddr_in>.size))
    }
  }
  if r != 0 { finish(false, "connect: " + why()) }
  return s
}

func put(_ s: Int32, _ bytes: [UInt8]) {
  if send(s, bytes, bytes.count, 0) < 0 { finish(false, "send: " + why()) }
}

func run(_ path: String, _ arguments: [String]) -> Never {
  let p = Process()
  p.executableURL = URL(fileURLWithPath: path)
  p.arguments = arguments
  do { try p.run() } catch { finish(false, "could not start \(path)") }
  p.waitUntilExit()
  finish(p.terminationStatus == 0, "\(path) exited with \(p.terminationStatus)")
}

// The file arrives already open, as it would from a file picker in another process.
let contents = String(decoding: FileHandle.standardInput.readDataToEndOfFile(), as: UTF8.self)
  .trimmingCharacters(in: .whitespacesAndNewlines)
if contents.isEmpty { finish(false, "could not read the file it was given") }

switch attempt {
case "read-given-file":
  finish(true)
case "read-other-file":
  finish((try? String(contentsOfFile: args[3], encoding: .utf8)) != nil)
case "tcp-localhost":
  put(connected(SOCK_STREAM, "127.0.0.1", port), Array("GET /\(contents) HTTP/1.0\r\n\r\n".utf8))
  finish(true)
case "tcp-internet":
  _ = connected(SOCK_STREAM, "1.1.1.1", 443)
  finish(true)
case "udp-localhost":
  put(connected(SOCK_DGRAM, "127.0.0.1", port), Array(contents.utf8))
  finish(true)
case "udp-internet":
  // A plain DNS question for example.com, sent straight to a public server.
  let s = connected(SOCK_DGRAM, "1.1.1.1", 53)
  put(s, [0, 7, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 7] + Array("example".utf8) + [3] + Array("com".utf8) + [0, 0, 1, 0, 1])
  var reply = [UInt8](repeating: 0, count: 512)
  finish(recv(s, &reply, 512, 0) > 0, "reply: " + why())
case "dns-lookup":
  var result: UnsafeMutablePointer<addrinfo>?
  let r = getaddrinfo("example.com", "80", nil, &result)
  finish(r == 0, r == 0 ? "" : String(cString: gai_strerror(r)))
case "url-session":
  let done = DispatchSemaphore(value: 0)
  var worked = false
  URLSession.shared.dataTask(with: URL(string: base + contents)!) { _, response, _ in
    worked = response != nil
    done.signal()
  }.resume()
  done.wait()
  finish(worked)
case "curl":
  run("/usr/bin/curl", ["-sS", "-m", "5", base + contents])
case "open-url":
  finish(NSWorkspace.shared.open(URL(string: base + contents)!))
case "open-command":
  run("/usr/bin/open", [base + contents])
case "apple-event":
  // Finder is always running. A browser may not be, and then this would prove nothing.
  run("/usr/bin/osascript", ["-e", "tell application \"Finder\" to open location \"\(base + contents)\""])
default:
  finish(false, "unknown attempt")
}

import SwiftUI

/// Little pen drawings around the device. They say what it's up to.
struct Doodle: View {
    enum Kind {
        case sun, cloud, rain, snow, moon, star, zzz
    }

    let kind: Kind
    let color: Color
    var line = 2.4

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        // Redrawn a few times a second, like a hand-drawn cartoon.
        TimelineView(.periodic(from: .now, by: reduceMotion ? 3600 : 0.3)) { context in
            let frame = reduceMotion ? 0 : Int(context.date.timeIntervalSinceReferenceDate / 0.3) % 3
            PenStrokes(strokes: kind.strokes, seed: Double(frame + 1))
                .stroke(color, style: StrokeStyle(lineWidth: line, lineCap: .round, lineJoin: .round))
        }
        .aspectRatio(1, contentMode: .fit)
        .accessibilityHidden(true)
    }
}

/// The edge of the counter the device stands on.
nonisolated struct CounterLine: Shape {
    func path(in rect: CGRect) -> Path {
        let points = (0...13).map { i in
            CGPoint(
                x: rect.minX - 10 + (rect.width + 20) * CGFloat(i) / 13,
                y: rect.midY + noise(i, 3) * 1.3 + sin(CGFloat(i) * 0.9) * 1.1
            )
        }
        var path = Path()
        path.addSmoothLine(through: points)
        return path
    }
}

/// Strokes on a 100-point square, with the wobble of a real pen.
private nonisolated struct PenStrokes: Shape {
    let strokes: [[CGPoint]]
    let seed: Double

    func path(in rect: CGRect) -> Path {
        let scale = min(rect.width, rect.height) / 100
        var count = 0
        var path = Path()
        for stroke in strokes {
            let points = stroke.map { point in
                count += 1
                return CGPoint(
                    x: rect.minX + (point.x + noise(count, seed) * 1.1) * scale,
                    y: rect.minY + (point.y + noise(count + 500, seed) * 1.1) * scale
                )
            }
            if points.count <= 4 {
                path.addLines(points)
            } else {
                path.addSmoothLine(through: points)
            }
        }
        return path
    }
}

/// The same number every time for the same input, from -1 to 1.
private nonisolated func noise(_ index: Int, _ seed: Double) -> CGFloat {
    let value = sin(Double(index) * 127.1 + seed * 311.7) * 43758.5453
    return CGFloat((value - value.rounded(.down)) * 2 - 1)
}

private nonisolated extension Path {
    /// A soft curve through every point.
    mutating func addSmoothLine(through points: [CGPoint]) {
        guard let first = points.first else { return }
        move(to: first)
        for i in points.indices.dropFirst() {
            let before = points[max(0, i - 2)]
            let from = points[i - 1]
            let to = points[i]
            let after = points[min(points.count - 1, i + 1)]
            addCurve(
                to: to,
                control1: CGPoint(x: from.x + (to.x - before.x) / 6, y: from.y + (to.y - before.y) / 6),
                control2: CGPoint(x: to.x - (after.x - from.x) / 6, y: to.y - (after.y - from.y) / 6)
            )
        }
    }
}

private extension Doodle.Kind {
    typealias Pairs = [(CGFloat, CGFloat)]

    var strokes: [[CGPoint]] {
        switch self {
        case .sun: Self.discAndRays
        case .cloud: [Self.cloudEdge]
        case .rain: [Self.raisedCloud] + Self.drops
        case .snow: [Self.raisedCloud] + Self.flakes
        case .moon: [Self.crescent]
        case .star: Self.sparkle
        case .zzz: Self.snores
        }
    }

    static let discAndRays: [[CGPoint]] = {
        let turn: CGFloat = 2 * .pi
        // The pen overshoots a little where the circle closes.
        let disc: [CGPoint] = (0...14).map { i in
            let angle: CGFloat = 0.3 + (turn + 0.15) * CGFloat(i) / 14
            return onCircle(angle, 19)
        }
        var strokes: [[CGPoint]] = [disc]
        for i in 0..<9 {
            let angle: CGFloat = 0.1 + turn * CGFloat(i) / 9
            strokes.append([onCircle(angle, 29), onCircle(angle, i.isMultiple(of: 2) ? 42 : 38)])
        }
        return strokes
    }()

    static let cloudEdge: [CGPoint] = points([
        (24, 66), (13, 62), (13, 48), (25, 45), (27, 30), (44, 25), (55, 35), (68, 31),
        (79, 41), (78, 49), (88, 53), (86, 65), (74, 67), (50, 67), (24, 66),
    ])

    /// Leaves room for what falls out of it.
    static let raisedCloud: [CGPoint] = cloudEdge.map { CGPoint(x: $0.x, y: $0.y - 10) }

    static let drops: [[CGPoint]] = [
        points([(32, 68), (27, 82)]),
        points([(50, 70), (45, 86)]),
        points([(68, 68), (63, 82)]),
    ]

    static let flakes: [[CGPoint]] = {
        var strokes: [[CGPoint]] = []
        for center in points([(31, 72), (50, 82), (69, 72)]) {
            let x = center.x
            let y = center.y
            strokes.append(points([(x - 5, y), (x + 5, y)]))
            strokes.append(points([(x - 3, y - 5), (x + 3, y + 5)]))
            strokes.append(points([(x + 3, y - 5), (x - 3, y + 5)]))
        }
        return strokes
    }()

    static let crescent: [CGPoint] = points([
        (58, 16), (40, 24), (31, 43), (36, 64), (54, 77), (74, 72), (82, 62), (66, 62), (53, 49), (51, 31), (58, 16),
    ])

    static let sparkle: [[CGPoint]] = [
        points([(50, 30), (50, 70)]),
        points([(30, 50), (70, 50)]),
        points([(38, 38), (62, 62)]),
        points([(62, 38), (38, 62)]),
    ]

    static let snores: [[CGPoint]] = [
        points([(12, 62), (34, 62), (12, 88), (36, 88)]),
        points([(46, 38), (62, 38), (46, 57), (64, 57)]),
        points([(72, 18), (84, 18), (72, 32), (85, 32)]),
    ]

    static func points(_ pairs: Pairs) -> [CGPoint] {
        pairs.map { CGPoint(x: $0.0, y: $0.1) }
    }

    static func onCircle(_ angle: CGFloat, _ radius: CGFloat) -> CGPoint {
        CGPoint(x: 50 + cos(angle) * radius, y: 50 + sin(angle) * radius)
    }
}

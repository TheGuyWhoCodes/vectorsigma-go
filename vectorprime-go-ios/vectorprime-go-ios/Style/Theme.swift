import SwiftUI

/// The device's own colors, on warm paper.
extension ShapeStyle where Self == Color {
    static var paper: Color { Color(red: 0.980, green: 0.969, blue: 0.941) }
    /// A shade under the paper, for controls to sit in.
    static var wash: Color { Color(red: 0.945, green: 0.922, blue: 0.871) }
    static var ink: Color { Color(red: 0.169, green: 0.153, blue: 0.129) }
    static var stone: Color { Color(red: 0.443, green: 0.416, blue: 0.373) }
    static var hairline: Color { Color(red: 0.902, green: 0.875, blue: 0.820) }
    static var clay: Color { Color(red: 0.690, green: 0.322, blue: 0.196) }
    static var sage: Color { Color(red: 0.424, green: 0.506, blue: 0.400) }
    static var softSage: Color { Color(red: 0.788, green: 0.839, blue: 0.761) }
    static var honey: Color { Color(red: 0.867, green: 0.604, blue: 0.184) }
    static var softHoney: Color { Color(red: 0.965, green: 0.827, blue: 0.545) }
    static var dusk: Color { Color(red: 0.435, green: 0.545, blue: 0.639) }
}

extension Font {
    static let pageTitle = Font.system(.largeTitle, design: .serif, weight: .medium)
    static let sectionTitle = Font.system(.title2, design: .serif, weight: .medium)
}

import SwiftUI

/// A round button for the things you reach for most.
struct QuickButton: View {
    let title: String
    let symbol: String
    var isOn = false
    let action: () -> Void

    @ScaledMetric(relativeTo: .title3) private var size = 58.0

    var body: some View {
        Button(action: action) {
            VStack(spacing: 7) {
                Image(systemName: symbol)
                    .font(.title3)
                    .contentTransition(.symbolEffect(.replace))
                    .foregroundStyle(isOn ? Color.paper : Color.ink)
                    .frame(width: size, height: size)
                    .background(isOn ? Color.ink : Color.wash, in: .circle)
                Text(title)
                    .font(.footnote)
                    .foregroundStyle(.stone)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
            .frame(maxWidth: .infinity)
            .contentShape(.rect)
        }
        .buttonStyle(Springy())
        .accessibilityAddTraits(isOn ? .isSelected : [])
        .sensoryFeedback(.selection, trigger: isOn)
    }
}

/// A slider you can grab anywhere. It fills like a jar.
struct JarSlider: View {
    let title: String
    let symbol: String
    let tint: Color
    let range: ClosedRange<Int>
    let value: Int
    let onChange: (Int) -> Void

    /// Where it stood when the finger landed. False means the finger went up or down, to scroll.
    @State private var grabbed: (value: Int, isSliding: Bool)?
    @ScaledMetric(relativeTo: .callout) private var height = 52.0

    private var share: CGFloat {
        CGFloat(value - range.lowerBound) / CGFloat(range.upperBound - range.lowerBound)
    }

    var body: some View {
        GeometryReader { space in
            ZStack(alignment: .leading) {
                Capsule()
                    .fill(tint)
                    // At its lowest it's still a full circle, so there's something to grab.
                    .frame(width: space.size.height + (space.size.width - space.size.height) * share)
                HStack(spacing: 10) {
                    Image(systemName: symbol)
                        .frame(width: 24)
                    Text(title)
                        .fontWeight(.medium)
                    Spacer()
                    Text("\(value)%")
                        .monospacedDigit()
                }
                .font(.callout)
                .foregroundStyle(.ink)
                .padding(.horizontal, 15)
            }
            .contentShape(.capsule)
            .gesture(
                DragGesture(minimumDistance: 8)
                    .onChanged { drag in slide(drag.translation, across: space.size.width - space.size.height) }
                    .onEnded { _ in grabbed = nil }
            )
        }
        .frame(height: height)
        .background(.wash, in: .capsule)
        .clipShape(.capsule)
        .sensoryFeedback(.selection, trigger: value / 10)
        .accessibilityElement()
        .accessibilityLabel(title)
        .accessibilityValue("\(value) percent")
        .accessibilityAdjustableAction { direction in
            switch direction {
            case .increment: onChange(min(range.upperBound, value + 10))
            case .decrement: onChange(max(range.lowerBound, value - 10))
            @unknown default: break
            }
        }
    }

    private func slide(_ distance: CGSize, across width: CGFloat) {
        let start = grabbed ?? (value, abs(distance.width) > abs(distance.height))
        grabbed = start
        guard start.isSliding else { return }
        let steps = distance.width / max(width, 1) * CGFloat(range.upperBound - range.lowerBound)
        let next = min(range.upperBound, max(range.lowerBound, start.value + Int(steps.rounded())))
        if next != value { onChange(next) }
    }
}

/// One line of a list: an icon, what it is, and how it's doing.
struct Row<Trailing: View>: View {
    let title: String
    var detail: String?
    let symbol: String
    @ViewBuilder var trailing: Trailing

    var body: some View {
        HStack(spacing: 14) {
            Image(systemName: symbol)
                .font(.body)
                .frame(width: 26)
            VStack(alignment: .leading, spacing: 1) {
                Text(title)
                    .font(.body.weight(.medium))
                if let detail {
                    Text(detail)
                        .font(.footnote)
                        .foregroundStyle(.stone)
                }
            }
            .multilineTextAlignment(.leading)
            Spacer(minLength: 8)
            trailing
        }
        .foregroundStyle(.ink)
        .frame(minHeight: 58)
        .contentShape(.rect)
        .overlay(alignment: .bottom) {
            Rectangle()
                .fill(.hairline)
                .frame(height: 1)
        }
    }
}

extension Row where Trailing == Chevron {
    init(title: String, detail: String?, symbol: String) {
        self.init(title: title, detail: detail, symbol: symbol) { Chevron() }
    }
}

struct Chevron: View {
    var body: some View {
        Image(systemName: "chevron.right")
            .font(.footnote.weight(.semibold))
            .foregroundStyle(.stone.opacity(0.6))
            .accessibilityHidden(true)
    }
}

/// Marks a control that isn't connected to the hardware yet.
struct PretendTag: View {
    var body: some View {
        Text("pretend")
            .font(.system(.subheadline, design: .serif))
            .italic()
            .foregroundStyle(.clay)
    }
}

/// Gives a little when pressed.
struct Springy: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.94 : 1)
            .animation(.spring(duration: 0.25, bounce: 0.5), value: configuration.isPressed)
    }
}

/// The one thing to do on a screen.
struct MainButton: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.body.weight(.semibold))
            .foregroundStyle(.paper)
            .frame(maxWidth: .infinity, minHeight: 54)
            .background(Color.ink.opacity(isEnabled ? 1 : 0.35), in: .capsule)
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(.spring(duration: 0.25, bounce: 0.5), value: configuration.isPressed)
    }
}

/// Text fields that look like they belong on the paper.
struct PaperField: ViewModifier {
    func body(content: Content) -> some View {
        content
            .padding(.horizontal, 16)
            .frame(minHeight: 50)
            .background(.wash, in: .rect(cornerRadius: 14))
            .foregroundStyle(.ink)
    }
}

/// The shared frame of the inner screens.
struct Page<Content: View>: View {
    let title: String
    @ViewBuilder var content: Content

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                Text(title)
                    .font(.pageTitle)
                    .foregroundStyle(.ink)
                    .accessibilityAddTraits(.isHeader)
                    .padding(.bottom, 14)
                content
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 24)
            .padding(.bottom, 40)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(Color.paper)
        .navigationBarTitleDisplayMode(.inline)
        .tint(.ink)
    }
}

/// The quiet explaining text under a title.
struct Note: View {
    let text: String

    init(_ text: String) { self.text = text }

    var body: some View {
        Text(text)
            .font(.subheadline)
            .foregroundStyle(.stone)
            .fixedSize(horizontal: false, vertical: true)
    }
}

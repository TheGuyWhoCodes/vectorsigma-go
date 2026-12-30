import RealityKit
import SwiftUI

/// The device on its counter, with doodles for whatever it's doing.
struct DeviceStage: View {
    nonisolated enum Mood: Equatable {
        case hello, asleep, lost
        case weather(code: Int?)
    }

    var look: DeviceRig.Look
    var mood: Mood

    @State private var rig = DeviceRig()
    @State private var dragged: CGFloat = 0
    @State private var hops = 0
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        GeometryReader { space in
            ZStack {
                CounterLine()
                    .stroke(Color.ink.opacity(0.7), style: StrokeStyle(lineWidth: 1.6, lineCap: .round))
                    .frame(height: 8)
                    .position(x: space.size.width / 2, y: space.size.height * 0.84)
                Ellipse()
                    .fill(Color(red: 0.48, green: 0.42, blue: 0.33).opacity(0.3))
                    .frame(width: space.size.width * 0.52, height: 26)
                    .blur(radius: 9)
                    .position(x: space.size.width / 2, y: space.size.height * 0.89)
                doodles
                device
                    .opacity(mood == .lost ? 0.45 : 1)
                    .saturation(mood == .lost ? 0.2 : 1)
            }
        }
        .animation(.easeOut(duration: 0.35), value: mood)
        .sensoryFeedback(.impact(weight: .light), trigger: hops)
    }

    private var device: some View {
        RealityView { content in
            content.camera = .virtual
            rig.prefersStillness = reduceMotion
            await rig.load()
            rig.show(look)
            content.add(rig.root)
            rig.subscription = content.subscribe(to: SceneEvents.Update.self) { event in
                rig.step(Float(event.deltaTime))
            }
        } update: { _ in
            rig.show(look)
        } placeholder: {
            Color.clear
        }
        .contentShape(.rect)
        .gesture(
            DragGesture(minimumDistance: 6)
                .onChanged { drag in
                    rig.turn(by: drag.translation.width - dragged)
                    dragged = drag.translation.width
                }
                .onEnded { drag in
                    dragged = 0
                    rig.letGo(speed: drag.velocity.width)
                }
        )
        .onTapGesture(count: 2) { rig.faceFront() }
        .onTapGesture {
            rig.hop()
            hops += 1
        }
        .accessibilityElement()
        .accessibilityLabel("The display, in 3D")
        .accessibilityHint("Drag to turn it")
    }

    @ViewBuilder private var doodles: some View {
        switch mood {
        case .hello:
            pinned(.star, .clay, size: 30, x: 0.1, y: 0.2)
            pinned(.sun, .honey, size: 66, x: 0.88, y: 0.1)
            pinned(.star, .honey, size: 20, x: 0.93, y: 0.42)
        case .asleep:
            pinned(.moon, .dusk, size: 62, x: 0.88, y: 0.02)
            pinned(.zzz, .sage, size: 50, x: 0.93, y: 0.34)
            pinned(.star, .honey, size: 18, x: 0.07, y: 0.16)
            pinned(.star, .honey, size: 14, x: 0.12, y: 0.4)
        case .lost:
            pinned(.cloud, .stone, size: 66, x: 0.88, y: 0.06)
        case .weather(let code):
            weather(code)
        }
    }

    @ViewBuilder private func weather(_ code: Int?) -> some View {
        switch code ?? 0 {
        case 0, 1:
            pinned(.sun, .honey, size: 74, x: 0.87, y: 0.04)
        case 2:
            pinned(.sun, .honey, size: 56, x: 0.78, y: -0.02)
            pinned(.cloud, .dusk, size: 58, x: 0.91, y: 0.09)
        case 71...77, 85, 86:
            pinned(.snow, .dusk, size: 74, x: 0.87, y: 0.05)
        case 51...:
            pinned(.rain, .dusk, size: 74, x: 0.87, y: 0.05)
        default:
            pinned(.cloud, .dusk, size: 72, x: 0.87, y: 0.05)
        }
    }

    private func pinned(_ kind: Doodle.Kind, _ color: Color, size: CGFloat, x: CGFloat, y: CGFloat) -> some View {
        GeometryReader { space in
            Doodle(kind: kind, color: color, line: size > 40 ? 2.4 : 1.8)
                .frame(width: size, height: size)
                .position(x: space.size.width * x, y: space.size.height * y)
        }
        .transition(.scale(scale: 0.6).combined(with: .opacity))
        .allowsHitTesting(false)
    }
}

#Preview {
    DeviceStage(look: .init(), mood: .weather(code: 2))
        .frame(height: 280)
        .background(Color.paper)
}

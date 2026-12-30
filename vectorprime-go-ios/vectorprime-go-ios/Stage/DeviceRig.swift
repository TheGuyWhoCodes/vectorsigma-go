import RealityKit
import simd
import UIKit

/// The 3D device: loads it, turns it, makes it hop, and shows a picture on its screen.
final class DeviceRig {
    nonisolated struct Look: Equatable {
        /// What's on the screen, or nil for the sample picture.
        var picture: CGImage?
        var isAsleep = false
        /// 0 to 1.
        var light: CGFloat = 1

        static func == (a: Look, b: Look) -> Bool {
            a.picture === b.picture && a.isAsleep == b.isAsleep && a.light == b.light
        }
    }

    let root = Entity()
    var subscription: EventSubscription?
    var prefersStillness = false

    private let turntable = Entity()
    private var screen: Entity?
    private var shown: Look?
    private var texture: (picture: CGImage, resource: TextureResource)?

    /// Turned a little to one side, so its shape shows.
    private static let rest: Float = 0.38
    private var angle: Float = -1.1
    private var spin: Float = 0
    private var target: Float? = rest
    private var isHeld = false
    private var height: Float = 0
    private var climb: Float = 0

    func load() async {
        guard screen == nil else { return }
        guard let device = try? await Entity(named: "Display", in: .main) else { return }
        turntable.addChild(device)
        root.addChild(turntable)
        screen = device.findEntity(named: "Screen").flatMap(Self.model)

        let camera = PerspectiveCamera()
        camera.camera.fieldOfViewInDegrees = 25
        camera.look(at: [0, 0.128, 0], from: [0, 0.28, 0.84], relativeTo: nil)
        root.addChild(camera)

        let window = DirectionalLight()
        window.light.color = UIColor(red: 1, green: 0.96, blue: 0.9, alpha: 1)
        window.light.intensity = 2200
        window.look(at: .zero, from: [-0.5, 0.9, 0.7], relativeTo: nil)
        root.addChild(window)

        if prefersStillness { angle = Self.rest }
        place()
    }

    /// The mesh may sit a level below the name it was given.
    private static func model(in entity: Entity) -> Entity? {
        if entity.components.has(ModelComponent.self) { return entity }
        for child in entity.children {
            if let found = model(in: child) { return found }
        }
        return nil
    }

    // MARK: The screen

    func show(_ look: Look) {
        guard look != shown, screen != nil else { return }
        shown = look
        Task { await paint(look) }
    }

    private func paint(_ look: Look) async {
        guard !look.isAsleep else { return cover(with: UnlitMaterial(color: UIColor(white: 0.035, alpha: 1))) }
        guard let picture = look.picture ?? Self.samplePicture else { return }
        if texture?.picture !== picture {
            guard let resource = try? await TextureResource(image: picture, options: .init(semantic: .color)) else { return }
            texture = (picture, resource)
        }
        // Something newer may have come along while that loaded.
        guard look == shown, let texture else { return }
        var glow = UnlitMaterial(applyPostProcessToneMap: false)
        glow.color = .init(tint: UIColor(white: 0.12 + 0.88 * look.light, alpha: 1), texture: .init(texture.resource))
        cover(with: glow)
    }

    private func cover(with material: any Material) {
        guard var model = screen?.components[ModelComponent.self] else { return }
        model.materials = [material]
        screen?.components.set(model)
    }

    private static let samplePicture = UIImage(named: "SampleScreen.jpg")?.cgImage

    // MARK: Moving

    func turn(by points: CGFloat) {
        isHeld = true
        target = nil
        angle += Float(points) * 0.011
    }

    func letGo(speed: CGFloat) {
        isHeld = false
        spin = prefersStillness ? 0 : max(-9, min(9, Float(speed) * 0.011))
    }

    func hop() {
        guard !prefersStillness, height == 0 else { return }
        climb = 0.42
    }

    func faceFront() {
        spin = 0
        // The short way round.
        let turns = ((angle - Self.rest) / (2 * .pi)).rounded()
        target = Self.rest + turns * 2 * .pi
    }

    func step(_ seconds: Float) {
        let seconds = min(seconds, 0.05)
        if !isHeld {
            if let target {
                angle += (target - angle) * (1 - exp(-4.5 * seconds))
                if abs(target - angle) < 0.001 { self.target = nil }
            } else {
                angle += spin * seconds
                spin *= exp(-2.6 * seconds)
            }
        }
        if climb != 0 || height > 0 {
            climb -= 3.4 * seconds
            height += climb * seconds
            if height <= 0 {
                height = 0
                // A small second bounce, then still.
                climb = climb < -0.12 ? -climb * 0.38 : 0
            }
        }
        place()
    }

    private func place() {
        turntable.orientation = simd_quatf(angle: angle, axis: [0, 1, 0])
        turntable.position.y = height
    }
}

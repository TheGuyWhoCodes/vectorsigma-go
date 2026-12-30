import AVFoundation
import SwiftUI
import Vision
import VisionKit

/// Looks for the display's pairing code.
struct ScannerScreen: View {
    let onFind: (PairingLink) -> Void

    /// Nil until the person has answered.
    @State private var mayUseCamera: Bool?

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Point at the code")
                .font(.pageTitle)
                .foregroundStyle(.ink)
            if !DataScannerViewController.isSupported {
                Note("This phone can't scan. Copy the link under the display's code, and paste it instead.")
            } else if mayUseCamera == true {
                Camera(onFind: onFind)
                    .clipShape(.rect(cornerRadius: 28))
            } else if mayUseCamera == false {
                Note("The camera is off for this app. Turn it on in Settings, or paste the pairing link instead.")
            }
            Spacer(minLength: 0)
        }
        .task {
            guard DataScannerViewController.isSupported else { return }
            mayUseCamera = await AVCaptureDevice.requestAccess(for: .video)
        }
        .padding(24)
        .padding(.top, 8)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(Color.paper)
        .presentationDragIndicator(.visible)
    }
}

private struct Camera: UIViewControllerRepresentable {
    let onFind: (PairingLink) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(onFind: onFind) }

    func makeUIViewController(context: Context) -> DataScannerViewController {
        let scanner = DataScannerViewController(
            recognizedDataTypes: [.barcode(symbologies: [.qr])],
            qualityLevel: .balanced,
            recognizesMultipleItems: false,
            isHighFrameRateTrackingEnabled: false,
            isPinchToZoomEnabled: true,
            isGuidanceEnabled: true,
            isHighlightingEnabled: true
        )
        scanner.delegate = context.coordinator
        return scanner
    }

    func updateUIViewController(_ scanner: DataScannerViewController, context: Context) {
        if !scanner.isScanning { try? scanner.startScanning() }
    }

    static func dismantleUIViewController(_ scanner: DataScannerViewController, coordinator: Coordinator) {
        scanner.stopScanning()
    }

    final class Coordinator: NSObject, DataScannerViewControllerDelegate {
        private let onFind: (PairingLink) -> Void
        private var isDone = false

        init(onFind: @escaping (PairingLink) -> Void) { self.onFind = onFind }

        func dataScanner(_ dataScanner: DataScannerViewController, didAdd addedItems: [RecognizedItem], allItems: [RecognizedItem]) {
            for case .barcode(let code) in addedItems {
                guard !isDone, let text = code.payloadStringValue, let link = PairingLink(text) else { continue }
                isDone = true
                onFind(link)
            }
        }
    }
}

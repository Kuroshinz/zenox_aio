import Foundation
import UIKit
import AuthenticationServices
import Capacitor

@objc(ZenoxNativeAuthPlugin)
public class ZenoxNativeAuthPlugin: CAPPlugin, CAPBridgedPlugin, ASWebAuthenticationPresentationContextProviding {
    public let identifier = "ZenoxNativeAuthPlugin"
    public let jsName = "ZenoxNativeAuth"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "startWebAuthSession", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise)
    ]

    private var activeAuthSession: ASWebAuthenticationSession?

    @objc func isAvailable(_ call: CAPPluginCall) {
        call.resolve(["available": true])
    }

    @objc func startWebAuthSession(_ call: CAPPluginCall) {
        guard let urlString = call.getString("url"), let authURL = URL(string: urlString) else {
            call.reject("Missing or invalid auth URL", "INVALID_URL")
            return
        }

        let callbackScheme = call.getString("callbackScheme") ?? "io.zenox.app"
        let ephemeral = call.getBool("ephemeral") ?? false

        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }

            // Cancel any lingering session before starting a fresh one.
            self.activeAuthSession?.cancel()
            self.activeAuthSession = nil

            let session = ASWebAuthenticationSession(
                url: authURL,
                callbackURLScheme: callbackScheme
            ) { [weak self] callbackURL, error in
                DispatchQueue.main.async {
                    self?.activeAuthSession = nil

                    if let error = error as NSError? {
                        if error.domain == ASWebAuthenticationSessionError.errorDomain &&
                            error.code == ASWebAuthenticationSessionError.canceledLogin.rawValue {
                            call.reject("AUTH_CANCELLED", "AUTH_CANCELLED", error)
                        } else {
                            call.reject(error.localizedDescription, "AUTH_FAILED", error)
                        }
                        return
                    }

                    guard let callbackURL = callbackURL else {
                        call.reject("No callback URL returned", "NO_CALLBACK")
                        return
                    }

                    call.resolve([
                        "url": callbackURL.absoluteString
                    ])
                }
            }

            session.presentationContextProvider = self
            session.prefersEphemeralWebBrowserSession = ephemeral

            self.activeAuthSession = session
            if !session.start() {
                self.activeAuthSession = nil
                call.reject("Failed to start ASWebAuthenticationSession", "START_FAILED")
            }
        }
    }

    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        if let window = self.bridge?.viewController?.view.window {
            return window
        }

        for scene in UIApplication.shared.connectedScenes {
            if let windowScene = scene as? UIWindowScene {
                if let keyWindow = windowScene.windows.first(where: { $0.isKeyWindow }) {
                    return keyWindow
                }
                if let firstWindow = windowScene.windows.first {
                    return firstWindow
                }
            }
        }

        if let appDelegateWindow = UIApplication.shared.delegate?.window ?? nil {
            return appDelegateWindow
        }

        return ASPresentationAnchor()
    }
}

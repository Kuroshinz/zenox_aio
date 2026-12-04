import UIKit
import Capacitor

class ZenoxBridgeViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(ZenoxNativeAuthPlugin())
        bridge?.registerPluginInstance(ZenoxCalendarWidgetPlugin())
    }
}

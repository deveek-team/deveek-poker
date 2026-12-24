# CapApp-SPM

The iOS app uses this local Swift package to link Capacitor and Cordova through Swift Package Manager. Capacitor manages [Package.swift](Package.swift) and the target under [Sources](Sources/CapApp-SPM/CapApp-SPM.swift).

Run `pnpm native` from the repository root after changing web assets or native plugins. Make dependency changes in the client project. A later sync can overwrite manual edits in this package.

See the [mobile build guide](../../../../../docs/DEVELOPMENT.md#移动端) for Xcode requirements and simulator checks.

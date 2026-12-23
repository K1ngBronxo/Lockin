import ExpoModulesCore
import UIKit

public class LockinGlassModule: Module {
  public func definition() -> ModuleDefinition {
    Name("LockinGlass")

    /// True when the system draws real Liquid Glass.
    Constants {
      #if compiler(>=6.2)
      if #available(iOS 26.0, *) { return ["isLiquidGlass": true] }
      #endif
      return ["isLiquidGlass": false]
    }

    View(GlassView.self) {
      Prop("clear") { (view: GlassView, value: Bool) in view.isClear = value }
      Prop("dark") { (view: GlassView, value: Bool) in view.isDark = value }
      Prop("tint") { (view: GlassView, value: UIColor?) in view.glassTint = value }
      Prop("radius") { (view: GlassView, value: Double) in view.radius = CGFloat(value) }
      OnViewDidUpdateProps { (view: GlassView) in view.apply() }
    }
  }
}

/// A glass background. It never takes touches, the React view on top does.
public class GlassView: ExpoView {
  var isClear = false
  var isDark = true
  var glassTint: UIColor?
  var radius: CGFloat = 0

  private let effectView = UIVisualEffectView(effect: nil)
  /// Light along the top edge. Older systems only, Liquid Glass draws its own.
  private let sheen = CAGradientLayer()

  public required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    isUserInteractionEnabled = false
    effectView.isUserInteractionEnabled = false
    addSubview(effectView)
  }

  public override func layoutSubviews() {
    super.layoutSubviews()
    effectView.frame = bounds
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    sheen.frame = bounds
    CATransaction.commit()
  }

  func apply() {
    effectView.overrideUserInterfaceStyle = isDark ? .dark : .light
    #if compiler(>=6.2)
    if #available(iOS 26.0, *) {
      let glass = UIGlassEffect(style: isClear ? .clear : .regular)
      glass.tintColor = glassTint
      effectView.effect = glass
      effectView.cornerConfiguration = .corners(radius: .fixed(Double(radius)))
      return
    }
    #endif
    effectView.effect = UIBlurEffect(style: isClear ? .systemUltraThinMaterial : .systemThinMaterial)
    effectView.contentView.backgroundColor = glassTint?.withAlphaComponent(isClear ? 0.62 : 0.86)
    effectView.clipsToBounds = true
    effectView.layer.cornerRadius = radius
    effectView.layer.cornerCurve = .continuous
    effectView.layer.borderWidth = 1 / UIScreen.main.scale
    effectView.layer.borderColor = UIColor.white.withAlphaComponent(isDark ? 0.24 : 0.7).cgColor
    if sheen.superlayer == nil { effectView.contentView.layer.addSublayer(sheen) }
    sheen.colors = [UIColor.white.withAlphaComponent(isDark ? 0.14 : 0.4).cgColor, UIColor.white.withAlphaComponent(0).cgColor]
    sheen.locations = [0, 0.55]
  }
}

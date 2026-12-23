// Headroom's iOS widgets:
// Today, plus the existing widgets:
// 1. Steps and VO2 max
// 2. Yearly Distance Goals (combined stacked progress bars with YTD pace markers)
// 3. Dedicated Running, Cycling, and Swimming yearly goal widgets (scallop badge + lock screen)
//
// Widgets can't open the app's database directly, so after every sync or goal edit the app writes
// a small JSON snapshot to the shared App Group (src/sync/widget.ts) and asks WidgetKit to redraw.
// All calculations happen in TypeScript; this file only formats and lays the views out.

import SwiftUI
import WidgetKit

private let appGroup = "group.com.manasmehrotra.headroom"
private let snapshotKey = "widget"

// MARK: - Data

struct YearlyGoalItem: Decodable, Identifiable {
  let sport: String
  let doneMi: Double
  let goalMi: Double
  let remainingMi: Double
  let progress: Double
  let percent: Int
  let paceDeltaMi: Double
  let neededPerWeekMi: Double?
  let hit: Bool

  var id: String { sport }

  var sportKind: GoalSport { GoalSport(rawValue: sport) ?? .run }

  var clampedProgress: Double { min(1, max(0, progress)) }

  var paceGood: Bool { hit || paceDeltaMi >= -0.05 }

  var doneText: String { formatMiles(doneMi) }
  var goalText: String { formatMiles(goalMi) }

  var doneCompact: String {
    if doneMi >= 1000 {
      let k = doneMi / 1000.0
      let raw = String(format: "%.1f", k)
      return (raw.hasSuffix(".0") ? String(raw.dropLast(2)) : raw) + "k"
    }
    return formatMiles(doneMi)
  }

  var paceDeltaText: String {
    if hit { return "Goal hit" }
    let rounded = (paceDeltaMi * 10).rounded() / 10
    if abs(rounded) < 0.1 { return "On pace" }
    return "\(rounded > 0 ? "+" : "-")\(formatMiles(abs(rounded))) mi"
  }

  var remainingLine: String {
    if hit {
      let bonus = doneMi - goalMi
      return bonus >= 0.1 ? "Goal hit · +\(formatMiles(bonus)) mi bonus" : "Goal hit"
    }
    let left = "\(formatMiles(remainingMi)) mi left"
    if let weekly = neededPerWeekMi {
      return "\(left) · \(formatMiles(weekly)) mi/wk"
    }
    return left
  }
}

struct YearlyGoalsSnapshot: Decodable {
  let year: Int
  let dayOfYear: Int
  let daysInYear: Int
  let elapsedFraction: Double
  let items: [YearlyGoalItem]

  var yearPercent: Int { Int((elapsedFraction * 100).rounded()) }

  func item(for sport: GoalSport) -> YearlyGoalItem? {
    items.first { $0.sport == sport.rawValue }
  }

  static let sample = YearlyGoalsSnapshot(
    year: Calendar.current.component(.year, from: Date()),
    dayOfYear: 237,
    daysInYear: 365,
    elapsedFraction: 0.65,
    items: [
      YearlyGoalItem(
        sport: "run", doneMi: 690, goalMi: 1000, remainingMi: 310,
        progress: 0.69, percent: 69, paceDeltaMi: 40, neededPerWeekMi: 17.2, hit: false),
      YearlyGoalItem(
        sport: "cycling", doneMi: 1450, goalMi: 2500, remainingMi: 1050,
        progress: 0.58, percent: 58, paceDeltaMi: -175, neededPerWeekMi: 58, hit: false),
      YearlyGoalItem(
        sport: "swim", doneMi: 52, goalMi: 50, remainingMi: 0,
        progress: 1.0, percent: 104, paceDeltaMi: 19.5, neededPerWeekMi: nil, hit: true),
    ]
  )
}

enum GoalSport: String, CaseIterable {
  case run
  case cycling
  case swim

  var title: String {
    switch self {
    case .run: return "Running"
    case .cycling: return "Cycling"
    case .swim: return "Swimming"
    }
  }

  var short: String {
    switch self {
    case .run: return "Run"
    case .cycling: return "Ride"
    case .swim: return "Swim"
    }
  }

  var sfSymbol: String {
    switch self {
    case .run: return "figure.run"
    case .cycling: return "figure.outdoor.cycle"
    case .swim: return "figure.pool.swim"
    }
  }

  var color: Color {
    switch self {
    case .run: return Palette.sportRun
    case .cycling: return Palette.sportCycling
    case .swim: return Palette.sportSwim
    }
  }

  var badgeBackground: Color {
    switch self {
    case .run: return Palette.sportRun.opacity(0.26)
    case .cycling: return Palette.sportCycling.opacity(0.26)
    case .swim: return Palette.sportSwim.opacity(0.26)
    }
  }
}

private func formatMiles(_ miles: Double) -> String {
  let absVal = abs(miles)
  if absVal >= 100 {
    return Int(miles.rounded()).formatted(.number)
  }
  let rounded = (miles * 10).rounded() / 10
  if rounded == rounded.rounded() {
    return Int(rounded).formatted(.number)
  }
  return String(format: "%.1f", rounded)
}

struct Snapshot: Decodable {
  let steps: Int?
  let stepGoal: Int
  let vo2: Double?
  let vo2Change: Double?
  let vo2Trend: String
  let yearlyGoals: YearlyGoalsSnapshot?
  /// Epoch milliseconds.
  let updatedAt: Double

  static func load() -> Snapshot? {
    guard
      let json = UserDefaults(suiteName: appGroup)?.string(forKey: snapshotKey),
      let data = json.data(using: .utf8)
    else { return nil }
    return try? JSONDecoder().decode(Snapshot.self, from: data)
  }

  /// Shown in the widget gallery before the app has synced anything.
  static let sample = Snapshot(
    steps: 6_420, stepGoal: 8_000, vo2: 45.3, vo2Change: 0.8, vo2Trend: "rising",
    yearlyGoals: .sample,
    updatedAt: Date().timeIntervalSince1970 * 1000)

  var progress: Double {
    guard let steps, stepGoal > 0 else { return 0 }
    return min(1, Double(steps) / Double(stepGoal))
  }

  var goalHit: Bool { (steps ?? 0) >= stepGoal }

  var stepsText: String { steps.map { $0.formatted(.number) } ?? "--" }

  /// 9684 -> "9.7k", 812 -> "812"
  var stepsCompact: String {
    guard let steps else { return "--" }
    if steps < 1000 { return "\(steps)" }
    let thousands = Double(steps) / 1000
    let text = steps >= 10_000 ? String(format: "%.0f", thousands) : String(format: "%.1f", thousands)
    return (text.hasSuffix(".0") ? String(text.dropLast(2)) : text) + "k"
  }

  var remainingText: String {
    guard let steps else { return "Open Headroom to sync" }
    return steps >= stepGoal ? "Goal hit" : "\((stepGoal - steps).formatted(.number)) to go"
  }

  var updatedText: String {
    Date(timeIntervalSince1970: updatedAt / 1000).formatted(date: .omitted, time: .shortened)
  }

  var vo2Text: String { vo2.map { String(format: "%.1f", $0) } ?? "--" }

  var trendText: String {
    guard vo2 != nil else { return "no reading" }
    guard let change = vo2Change else { return "first reading" }
    let arrow = vo2Trend == "rising" ? "▲" : vo2Trend == "falling" ? "▼" : "→"
    return "\(arrow) \(change > 0 ? "+" : "")\(String(format: "%.1f", change))"
  }
}

// MARK: - Timeline

struct StatsEntry: TimelineEntry {
  let date: Date
  let snapshot: Snapshot?
}

struct Provider: TimelineProvider {
  func placeholder(in context: Context) -> StatsEntry {
    StatsEntry(date: .now, snapshot: .sample)
  }

  func getSnapshot(in context: Context, completion: @escaping (StatsEntry) -> Void) {
    completion(StatsEntry(date: .now, snapshot: Snapshot.load() ?? (context.isPreview ? .sample : nil)))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<StatsEntry>) -> Void) {
    // The app reloads widgets after each sync or goal edit; this later refresh is only a fallback.
    let entry = StatsEntry(date: .now, snapshot: Snapshot.load())
    completion(Timeline(entries: [entry], policy: .after(.now.addingTimeInterval(30 * 60))))
  }
}

// MARK: - Look

/// Material You Ocean palette, aligned with src/ui/theme.ts.
private enum Palette {
  static let primary = Color(red: 144 / 255, green: 205 / 255, blue: 255 / 255)
  static let primaryContainer = Color(red: 0 / 255, green: 75 / 255, blue: 112 / 255)
  static let tertiary = Color(red: 214 / 255, green: 190 / 255, blue: 229 / 255)
  static let tertiaryContainer = Color(red: 82 / 255, green: 63 / 255, blue: 96 / 255)
  static let onTertiaryContainer = Color(red: 242 / 255, green: 218 / 255, blue: 255 / 255)
  static let success = Color(red: 122 / 255, green: 223 / 255, blue: 160 / 255)
  static let successContainer = Color(red: 20 / 255, green: 73 / 255, blue: 46 / 255)
  static let dim = Color(red: 186 / 255, green: 196 / 255, blue: 208 / 255)
  static let warning = Color(red: 244 / 255, green: 201 / 255, blue: 107 / 255)
  static let warningContainer = Color(red: 74 / 255, green: 56 / 255, blue: 11 / 255)
  static let sportRun = Color(red: 61 / 255, green: 155 / 255, blue: 224 / 255)
  static let sportCycling = Color(red: 217 / 255, green: 119 / 255, blue: 43 / 255)
  static let sportSwim = Color(red: 212 / 255, green: 92 / 255, blue: 158 / 255)
  /// Material You Ocean dark ambient wash.
  static let backdrop = LinearGradient(
    colors: [
      Color(red: 24 / 255, green: 42 / 255, blue: 59 / 255),
      Color(red: 19 / 255, green: 28 / 255, blue: 38 / 255),
      Color(red: 16 / 255, green: 20 / 255, blue: 24 / 255),
    ],
    startPoint: .topLeading, endPoint: .bottomTrailing)
}

private struct ScallopShape: Shape {
  func path(in rect: CGRect) -> Path {
    let cx = rect.midX
    let cy = rect.midY
    let scale = min(rect.width, rect.height) / 100.0
    let lobes = 10.0
    let rOuter = 47.0 * scale
    let rInner = 40.5 * scale
    var path = Path()
    for i in 0...120 {
      let a = (Double(i) / 120.0) * .pi * 2.0
      let r = (rOuter + rInner) / 2.0 + ((rOuter - rInner) / 2.0) * cos(lobes * a)
      let pt = CGPoint(x: cx + r * cos(a), y: cy + r * sin(a))
      if i == 0 { path.move(to: pt) } else { path.addLine(to: pt) }
    }
    path.closeSubpath()
    return path
  }
}

private struct Caption: View {
  let text: String
  init(_ text: String) { self.text = text }
  var body: some View {
    Text(text).font(.system(size: 10, weight: .semibold)).tracking(0.8).foregroundStyle(Palette.dim)
  }
}

private struct BigNumber: View {
  let text: String
  var body: some View {
    Text(text)
      .font(.system(size: 26, weight: .bold, design: .rounded))
      .foregroundStyle(.white)
      .minimumScaleFactor(0.6)
      .lineLimit(1)
  }
}

private struct PaceBar: View {
  let progress: Double
  let elapsedFraction: Double
  let tint: Color
  var height: CGFloat = 7

  var body: some View {
    GeometryReader { geo in
      let width = geo.size.width
      let fillWidth = max(0, min(width, width * min(1, max(0, progress))))
      let tickX = max(2, min(width - 2, width * min(1, max(0, elapsedFraction))))

      ZStack(alignment: .leading) {
        Capsule()
          .fill(Color.white.opacity(0.14))
          .frame(height: height)
        if fillWidth > 0 {
          Capsule()
            .fill(tint)
            .frame(width: max(height, fillWidth), height: height)
        }
        RoundedRectangle(cornerRadius: 1)
          .fill(Color.white.opacity(0.88))
          .frame(width: 2, height: height + 4)
          .offset(x: tickX - 1)
      }
      .frame(maxHeight: .infinity, alignment: .center)
    }
    .frame(height: height + 4)
  }
}

private struct DeltaPill: View {
  let text: String
  let good: Bool

  var body: some View {
    Text(text)
      .font(.system(size: 10, weight: .semibold, design: .rounded))
      .foregroundStyle(good ? Palette.success : Palette.warning)
      .padding(.horizontal, 6)
      .padding(.vertical, 2)
      .background(Capsule().fill(good ? Palette.successContainer : Palette.warningContainer))
      .lineLimit(1)
  }
}

// MARK: - Steps & VO2 Views

private func trendColor(_ s: Snapshot) -> Color {
  s.vo2Trend == "rising" ? Palette.tertiary : s.vo2Trend == "falling" ? Palette.warning : Palette.dim
}

private struct StepsBar: View {
  let snapshot: Snapshot
  var body: some View {
    ProgressView(value: snapshot.progress)
      .tint(snapshot.goalHit ? Palette.success : Palette.primary)
  }
}

// Home screen, medium: steps on the left, scalloped VO2 max badge on the right, matching Android.
private struct MediumView: View {
  let s: Snapshot
  var body: some View {
    HStack(alignment: .center, spacing: 16) {
      VStack(alignment: .leading, spacing: 4) {
        Caption("STEPS")
        HStack(alignment: .firstTextBaseline, spacing: 6) {
          BigNumber(text: s.stepsText)
          Text("of \(s.stepGoal.formatted(.number))").font(.caption).foregroundStyle(Palette.dim)
        }
        StepsBar(snapshot: s)
        Text("\(s.remainingText) · \(s.updatedText)").font(.caption2).foregroundStyle(Palette.dim).lineLimit(1)
      }
      VStack(alignment: .center, spacing: 4) {
        ZStack {
          ScallopShape().fill(Palette.tertiaryContainer).frame(width: 64, height: 64)
          Text(s.vo2Text)
            .font(.system(size: 20, weight: .bold, design: .rounded))
            .foregroundStyle(Palette.onTertiaryContainer)
            .minimumScaleFactor(0.6)
            .lineLimit(1)
        }
        Text(s.trendText).font(.caption2).foregroundStyle(trendColor(s)).lineLimit(1)
      }
      .frame(minWidth: 72, alignment: .center)
    }
  }
}

// Home screen, small: steps up top, VO2 max underneath.
private struct SmallView: View {
  let s: Snapshot
  var body: some View {
    VStack(alignment: .leading, spacing: 5) {
      Caption("STEPS")
      BigNumber(text: s.stepsText)
      StepsBar(snapshot: s)
      Text(s.remainingText).font(.caption2).foregroundStyle(Palette.dim).lineLimit(1)
      Spacer(minLength: 0)
      HStack(alignment: .firstTextBaseline, spacing: 4) {
        Caption("VO2")
        Text(s.vo2Text).font(.system(size: 15, weight: .bold, design: .rounded)).foregroundStyle(.white)
        Text(s.trendText).font(.caption2).foregroundStyle(trendColor(s)).lineLimit(1)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

// Lock screen: a ring filling toward the goal.
private struct CircularView: View {
  let s: Snapshot
  var body: some View {
    Gauge(value: s.progress) {
      Image(systemName: "figure.walk")
    } currentValueLabel: {
      Text(s.stepsCompact)
    }
    .gaugeStyle(.accessoryCircularCapacity)
  }
}

// Lock screen: both numbers with a bar.
private struct RectangularView: View {
  let s: Snapshot
  var body: some View {
    VStack(alignment: .leading, spacing: 2) {
      Text("\(s.stepsText) steps").font(.headline).widgetAccentable()
      Gauge(value: s.progress) { EmptyView() }.gaugeStyle(.accessoryLinearCapacity)
      Text("VO2 max \(s.vo2Text)  \(s.trendText)").font(.caption).lineLimit(1)
    }
  }
}

struct StatsWidgetView: View {
  @Environment(\.widgetFamily) private var family
  let entry: StatsEntry

  var body: some View {
    content.containerBackground(for: .widget) { Palette.backdrop }
  }

  @ViewBuilder private var content: some View {
    if let s = entry.snapshot {
      switch family {
      case .accessoryCircular: CircularView(s: s)
      case .accessoryRectangular: RectangularView(s: s)
      case .accessoryInline: Text("\(s.stepsCompact) steps · VO2 \(s.vo2Text)")
      case .systemSmall: SmallView(s: s)
      default: MediumView(s: s)
      }
    } else if family == .accessoryInline || family == .accessoryCircular || family == .accessoryRectangular {
      Text("Open Headroom")
    } else {
      VStack(alignment: .leading, spacing: 4) {
        Caption("HEADROOM")
        Text("Open the app to sync your steps and VO2 max.").font(.caption).foregroundStyle(.white)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    }
  }
}

// MARK: - Combined Yearly Distance Goals Widget (Option A: Stacked Bars + Pace Tick)

private struct CombinedGoalsMediumView: View {
  let goals: YearlyGoalsSnapshot

  var body: some View {
    VStack(alignment: .leading, spacing: goals.items.count <= 2 ? 10 : 7) {
      HStack {
        Caption("\(goals.year) DISTANCE GOALS")
        Spacer()
        Text("\(goals.yearPercent)% of year")
          .font(.system(size: 10, weight: .medium, design: .rounded))
          .foregroundStyle(Palette.dim)
      }

      Spacer(minLength: 0)

      ForEach(goals.items) { item in
        let kind = item.sportKind
        let tint = item.hit ? Palette.success : kind.color
        VStack(alignment: .leading, spacing: 3) {
          HStack(spacing: 5) {
            Image(systemName: kind.sfSymbol)
              .font(.system(size: 11, weight: .semibold))
              .foregroundStyle(tint)
              .frame(width: 14)
            Text(kind.short)
              .font(.system(size: 12, weight: .semibold))
              .foregroundStyle(.white)
            Text("\(item.doneText) / \(item.goalText) mi")
              .font(.system(size: 11, weight: .medium, design: .rounded))
              .foregroundStyle(Palette.dim)
              .lineLimit(1)
              .minimumScaleFactor(0.8)
            Spacer(minLength: 4)
            DeltaPill(text: item.paceDeltaText, good: item.paceGood)
            Text("\(item.percent)%")
              .font(.system(size: 12, weight: .bold, design: .rounded))
              .foregroundStyle(.white)
              .frame(minWidth: 32, alignment: .trailing)
          }
          PaceBar(
            progress: item.clampedProgress,
            elapsedFraction: goals.elapsedFraction,
            tint: tint,
            height: goals.items.count == 1 ? 10 : 6
          )
          if goals.items.count == 1 {
            Text(item.remainingLine)
              .font(.caption2)
              .foregroundStyle(Palette.dim)
              .padding(.top, 2)
          }
        }
      }

      Spacer(minLength: 0)
    }
  }
}

private struct CombinedGoalsSmallView: View {
  let goals: YearlyGoalsSnapshot

  var body: some View {
    VStack(alignment: .leading, spacing: goals.items.count <= 2 ? 9 : 6) {
      HStack {
        Caption("\(goals.year)")
        Spacer()
        Text("\(goals.yearPercent)% yr")
          .font(.system(size: 10, weight: .medium, design: .rounded))
          .foregroundStyle(Palette.dim)
      }

      Spacer(minLength: 0)

      ForEach(goals.items) { item in
        let kind = item.sportKind
        let tint = item.hit ? Palette.success : kind.color
        VStack(alignment: .leading, spacing: 2) {
          HStack(spacing: 4) {
            Image(systemName: kind.sfSymbol)
              .font(.system(size: 10, weight: .semibold))
              .foregroundStyle(tint)
              .frame(width: 12)
            Text("\(item.doneCompact) mi")
              .font(.system(size: 11, weight: .bold, design: .rounded))
              .foregroundStyle(.white)
              .lineLimit(1)
            Spacer(minLength: 2)
            Text("\(item.percent)%")
              .font(.system(size: 11, weight: .semibold, design: .rounded))
              .foregroundStyle(Palette.dim)
          }
          PaceBar(
            progress: item.clampedProgress,
            elapsedFraction: goals.elapsedFraction,
            tint: tint,
            height: goals.items.count == 1 ? 8 : 5
          )
        }
      }

      Spacer(minLength: 0)
    }
  }
}

struct YearlyGoalsWidgetView: View {
  @Environment(\.widgetFamily) private var family
  let entry: StatsEntry

  var body: some View {
    content.containerBackground(for: .widget) { Palette.backdrop }
  }

  @ViewBuilder private var content: some View {
    if let goals = entry.snapshot?.yearlyGoals, !goals.items.isEmpty {
      if family == .systemSmall {
        CombinedGoalsSmallView(goals: goals)
      } else {
        CombinedGoalsMediumView(goals: goals)
      }
    } else {
      VStack(alignment: .leading, spacing: 6) {
        Caption("YEARLY GOALS")
        Text("Set a running, cycling, or swimming goal in Headroom Settings.")
          .font(.caption)
          .foregroundStyle(.white)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    }
  }
}

// MARK: - Dedicated Per-Sport Yearly Goal Widget (Option D: Scallop Badge + Pace Bar)

private struct SingleSportMediumView: View {
  let sport: GoalSport
  let year: Int
  let elapsedFraction: Double
  let item: YearlyGoalItem

  var body: some View {
    let tint = item.hit ? Palette.success : sport.color
    let badgeBg = item.hit ? Palette.successContainer : sport.badgeBackground
    let badgeFg = item.hit ? Palette.success : Color.white

    HStack(alignment: .center, spacing: 14) {
      VStack(alignment: .leading, spacing: 5) {
        HStack(spacing: 5) {
          Image(systemName: sport.sfSymbol)
            .font(.system(size: 11, weight: .semibold))
            .foregroundStyle(tint)
          Caption("\(year) \(sport.title.uppercased())")
        }
        HStack(alignment: .firstTextBaseline, spacing: 5) {
          BigNumber(text: item.doneText)
          Text("of \(item.goalText) mi")
            .font(.caption)
            .foregroundStyle(Palette.dim)
            .lineLimit(1)
        }
        PaceBar(progress: item.clampedProgress, elapsedFraction: elapsedFraction, tint: tint, height: 8)
        Text(item.remainingLine)
          .font(.caption2)
          .foregroundStyle(Palette.dim)
          .lineLimit(1)
      }

      VStack(alignment: .center, spacing: 5) {
        ZStack {
          ScallopShape().fill(badgeBg).frame(width: 66, height: 66)
          Text("\(item.percent)%")
            .font(.system(size: 18, weight: .bold, design: .rounded))
            .foregroundStyle(badgeFg)
            .minimumScaleFactor(0.6)
            .lineLimit(1)
        }
        DeltaPill(text: item.paceDeltaText, good: item.paceGood)
      }
      .frame(minWidth: 74, alignment: .center)
    }
  }
}

private struct SingleSportSmallView: View {
  let sport: GoalSport
  let year: Int
  let elapsedFraction: Double
  let item: YearlyGoalItem

  var body: some View {
    let tint = item.hit ? Palette.success : sport.color

    VStack(alignment: .leading, spacing: 5) {
      HStack {
        Caption("\(sport.short.uppercased()) \(year)")
        Spacer()
        Image(systemName: sport.sfSymbol)
          .font(.system(size: 12, weight: .semibold))
          .foregroundStyle(tint)
      }
      Spacer(minLength: 0)
      HStack(alignment: .firstTextBaseline, spacing: 3) {
        BigNumber(text: item.doneText)
        Text("mi").font(.caption2).foregroundStyle(Palette.dim)
      }
      Text("of \(item.goalText) mi")
        .font(.caption2)
        .foregroundStyle(Palette.dim)
        .lineLimit(1)
      Spacer(minLength: 0)
      PaceBar(progress: item.clampedProgress, elapsedFraction: elapsedFraction, tint: tint, height: 6)
      HStack {
        Text("\(item.percent)%")
          .font(.system(size: 11, weight: .bold, design: .rounded))
          .foregroundStyle(.white)
        Spacer()
        Text(item.paceDeltaText)
          .font(.system(size: 10, weight: .semibold, design: .rounded))
          .foregroundStyle(item.paceGood ? Palette.success : Palette.warning)
          .lineLimit(1)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

private struct SingleSportCircularView: View {
  let sport: GoalSport
  let item: YearlyGoalItem

  var body: some View {
    Gauge(value: item.clampedProgress) {
      Image(systemName: sport.sfSymbol)
    } currentValueLabel: {
      Text("\(item.percent)%")
    }
    .gaugeStyle(.accessoryCircularCapacity)
  }
}

private struct SingleSportRectangularView: View {
  let sport: GoalSport
  let year: Int
  let item: YearlyGoalItem

  var body: some View {
    VStack(alignment: .leading, spacing: 2) {
      HStack {
        Text("\(sport.title) \(year)").font(.headline).widgetAccentable()
        Spacer()
        Text("\(item.percent)%").font(.caption).bold()
      }
      Gauge(value: item.clampedProgress) { EmptyView() }.gaugeStyle(.accessoryLinearCapacity)
      Text("\(item.doneText) / \(item.goalText) mi").font(.caption).lineLimit(1)
    }
  }
}

struct SingleSportGoalWidgetView: View {
  @Environment(\.widgetFamily) private var family
  let sport: GoalSport
  let entry: StatsEntry

  var body: some View {
    content.containerBackground(for: .widget) { Palette.backdrop }
  }

  @ViewBuilder private var content: some View {
    if let goals = entry.snapshot?.yearlyGoals, let item = goals.item(for: sport) {
      switch family {
      case .accessoryCircular:
        SingleSportCircularView(sport: sport, item: item)
      case .accessoryRectangular:
        SingleSportRectangularView(sport: sport, year: goals.year, item: item)
      case .accessoryInline:
        Text("\(sport.short) \(item.doneText)/\(item.goalText) mi (\(item.percent)%)")
      case .systemSmall:
        SingleSportSmallView(sport: sport, year: goals.year, elapsedFraction: goals.elapsedFraction, item: item)
      default:
        SingleSportMediumView(sport: sport, year: goals.year, elapsedFraction: goals.elapsedFraction, item: item)
      }
    } else if family == .accessoryInline || family == .accessoryCircular || family == .accessoryRectangular {
      Text("Set \(sport.short) goal")
    } else {
      VStack(alignment: .leading, spacing: 6) {
        HStack(spacing: 5) {
          Image(systemName: sport.sfSymbol)
            .font(.system(size: 11, weight: .semibold))
            .foregroundStyle(sport.color)
          Caption(sport.title.uppercased())
        }
        Text("Set a yearly \(sport.title.lowercased()) goal in Headroom Settings.")
          .font(.caption)
          .foregroundStyle(.white)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    }
  }
}

// MARK: - Widgets

struct HeadroomStatsWidget: Widget {
  let kind = "HeadroomStats"

  var body: some WidgetConfiguration {
    StaticConfiguration(kind: kind, provider: Provider()) { entry in
      StatsWidgetView(entry: entry)
    }
    .configurationDisplayName("Steps and VO2 max")
    .description("Steps today against your goal, and your latest VO2 max.")
    .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular, .accessoryInline])
  }
}

struct HeadroomYearlyGoalsWidget: Widget {
  let kind = "HeadroomYearlyGoals"

  var body: some WidgetConfiguration {
    StaticConfiguration(kind: kind, provider: Provider()) { entry in
      YearlyGoalsWidgetView(entry: entry)
    }
    .configurationDisplayName("Yearly Distance Goals")
    .description("Running, cycling, and swimming distance progress for the year with pace markers.")
    .supportedFamilies([.systemSmall, .systemMedium])
  }
}

struct HeadroomRunGoalWidget: Widget {
  let kind = "HeadroomRunGoal"

  var body: some WidgetConfiguration {
    StaticConfiguration(kind: kind, provider: Provider()) { entry in
      SingleSportGoalWidgetView(sport: .run, entry: entry)
    }
    .configurationDisplayName("Yearly Running Goal")
    .description("Track your yearly running miles against your goal and pace.")
    .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular, .accessoryInline])
  }
}

struct HeadroomCyclingGoalWidget: Widget {
  let kind = "HeadroomCyclingGoal"

  var body: some WidgetConfiguration {
    StaticConfiguration(kind: kind, provider: Provider()) { entry in
      SingleSportGoalWidgetView(sport: .cycling, entry: entry)
    }
    .configurationDisplayName("Yearly Cycling Goal")
    .description("Track your yearly cycling miles against your goal and pace.")
    .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular, .accessoryInline])
  }
}

struct HeadroomSwimGoalWidget: Widget {
  let kind = "HeadroomSwimGoal"

  var body: some WidgetConfiguration {
    StaticConfiguration(kind: kind, provider: Provider()) { entry in
      SingleSportGoalWidgetView(sport: .swim, entry: entry)
    }
    .configurationDisplayName("Yearly Swimming Goal")
    .description("Track your yearly swimming miles against your goal and pace.")
    .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular, .accessoryInline])
  }
}

@main
struct HeadroomWidgets: WidgetBundle {
  var body: some Widget {
    HeadroomTodayWidget()
    HeadroomStatsWidget()
    HeadroomYearlyGoalsWidget()
    HeadroomRunGoalWidget()
    HeadroomCyclingGoalWidget()
    HeadroomSwimGoalWidget()
  }
}

// MARK: - Today

private struct TodayPlan: Decodable {
  let kind: String
  let title: String
  let detail: String
  let minutes: Int?
  let score: String

  static let sample = TodayPlan(kind: "run", title: "Easy run", detail: "40 min · Easy effort", minutes: 40, score: "Readiness 82")
  static let empty = TodayPlan(kind: "rest", title: "Today's plan", detail: "Open Headroom to sync", minutes: nil, score: "Readiness —")
  var symbol: String {
    switch kind {
    case "run": return "figure.run"
    case "bike": return "figure.outdoor.cycle"
    case "swim": return "figure.pool.swim"
    case "strength": return "dumbbell.fill"
    case "mobility": return "figure.cooldown"
    case "tennis": return "tennisball"
    case "race": return "flag.checkered"
    case "done": return "checkmark.circle.fill"
    default: return "moon.stars.fill"
    }
  }
}

private struct TodayEntry: TimelineEntry {
  let date: Date
  let plan: TodayPlan
}

private struct TodayProvider: TimelineProvider {
  func placeholder(in context: Context) -> TodayEntry { TodayEntry(date: .now, plan: .sample) }

  private func entries() -> [TodayEntry] {
    let json = UserDefaults(suiteName: appGroup)?.string(forKey: "todayPlan") ?? "{}"
    let plans = (try? JSONDecoder().decode([String: TodayPlan].self, from: Data(json.utf8))) ?? [:]
    let format = DateFormatter()
    format.locale = Locale(identifier: "en_US_POSIX")
    format.calendar = Calendar(identifier: .gregorian)
    format.timeZone = .current
    format.dateFormat = "yyyy-MM-dd"
    let now = Date()
    let calendar = Calendar.current
    // Include an expiry entry so an old workout never persists into the following day.
    return (0...2).compactMap { offset in
      guard let day = calendar.date(byAdding: .day, value: offset, to: now) else { return nil }
      let date = offset == 0 ? now : calendar.startOfDay(for: day)
      return TodayEntry(date: date, plan: plans[format.string(from: date)] ?? .empty)
    }
  }

  func getSnapshot(in context: Context, completion: @escaping (TodayEntry) -> Void) {
    completion(context.isPreview ? placeholder(in: context) : entries().first ?? TodayEntry(date: .now, plan: .empty))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<TodayEntry>) -> Void) {
    completion(Timeline(entries: entries(), policy: .after(.now.addingTimeInterval(1800))))
  }
}

private struct SummitMark: View {
  var body: some View {
    Canvas { ctx, size in
      ctx.scaleBy(x: size.width / 100, y: size.height / 100)
      ctx.fill(Path(ellipseIn: CGRect(x: 0, y: 0, width: 100, height: 100)), with: .color(Color(red: 0.565, green: 0.914, blue: 0.722)))
      ctx.fill(Path(ellipseIn: CGRect(x: 27, y: 23, width: 18, height: 18)), with: .color(.white))
      var trail = Path()
      trail.addLines([CGPoint(x: 19,y: 66), CGPoint(x: 35,y: 51), CGPoint(x: 44,y: 58), CGPoint(x: 61,y: 31), CGPoint(x: 79,y: 66)])
      ctx.stroke(trail, with: .color(Color(red: 0.063, green: 0.235, blue: 0.247)), style: StrokeStyle(lineWidth: 10, lineCap: .round, lineJoin: .round))
    }.frame(width: 22, height: 22).accessibilityHidden(true)
  }
}

private struct TodayWidgetView: View {
  let entry: TodayEntry
  @Environment(\.widgetFamily) private var family
  @Environment(\.colorScheme) private var scheme
  private var plan: TodayPlan { entry.plan }
  private var dark: Bool { scheme == .dark }
  private var accent: Color { dark ? Palette.primary : Color(red: 0, green: 0.32, blue: 0.53) }

  var body: some View {
    content
      .widgetURL(URL(string: "headroom:///today-plan"))
      .containerBackground(for: .widget) {
        if family == .systemMedium {
          dark ? Color(red: 0, green: 0.247, blue: 0.376) : Color(red: 0.81, green: 0.91, blue: 1)
        } else {
          dark ? Color(red: 0.11, green: 0.14, blue: 0.17) : Color(red: 0.92, green: 0.94, blue: 0.96)
        }
      }
  }

  @ViewBuilder private var content: some View {
    switch family {
    case .accessoryInline:
      Label([plan.title, plan.detail].filter { !$0.isEmpty }.joined(separator: " · "), systemImage: plan.symbol)
    case .accessoryRectangular:
      HStack {
        Image(systemName: plan.symbol).font(.title2)
        VStack(alignment: .leading) {
          Text(plan.title).bold()
          Text(plan.detail).font(.caption)
        }
      }.lineLimit(1).minimumScaleFactor(0.72)
    case .systemMedium:
      VStack(alignment: .leading, spacing: 4) {
        HStack {
          SummitMark()
          Text("Today").bold()
          Spacer()
          Text(entry.date, format: .dateTime.weekday(.abbreviated).month(.abbreviated).day()).opacity(0.8)
        }.font(.caption)
        HStack {
          VStack(alignment: .leading, spacing: 3) {
            Text(plan.title).font(.system(size: 30, weight: .bold, design: .rounded)).lineLimit(2)
            if !plan.detail.isEmpty { Text(plan.detail).font(.subheadline).opacity(0.85) }
          }.minimumScaleFactor(0.65)
          Spacer(minLength: 3)
          ZStack {
            ScallopShape().fill(accent)
            Image(systemName: plan.symbol).font(.system(size: 36, weight: .medium))
              .foregroundStyle(dark ? Color(red: 0, green: 0.2, blue: 0.31) : .white)
          }.frame(width: 78, height: 78)
        }.frame(maxHeight: .infinity)
        HStack {
          Text(plan.score).privacySensitive()
          Spacer()
          Text("View plan ↗")
        }.font(.caption.bold()).lineLimit(1).minimumScaleFactor(0.75)
      }
    default:
      VStack(alignment: .leading, spacing: 4) {
        Label("Today", systemImage: plan.symbol).foregroundStyle(accent).font(.subheadline.bold())
        Spacer(minLength: 0)
        Text(plan.minutes.map { String($0) + " min" } ?? plan.title)
          .font(.system(size: 28, weight: .bold, design: .rounded)).lineLimit(1).minimumScaleFactor(0.55)
        Text(plan.minutes == nil ? plan.detail : plan.title).font(.subheadline).lineLimit(2).minimumScaleFactor(0.75)
        Spacer(minLength: 0)
        HStack {
          Text(plan.score).privacySensitive().padding(.horizontal, 8).padding(.vertical, 5)
            .background(accent.opacity(0.15), in: Capsule()).foregroundStyle(accent)
          Spacer(minLength: 0)
          Image(systemName: "arrow.up.right")
        }.font(.caption.bold()).lineLimit(1).minimumScaleFactor(0.7)
      }.frame(maxWidth: .infinity, alignment: .leading)
    }
  }
}

private struct HeadroomTodayWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "HeadroomToday", provider: TodayProvider()) { entry in
      TodayWidgetView(entry: entry)
    }
    .configurationDisplayName("Today")
    .description("Your workout and readiness. Tap to open today's plan.")
    .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryInline])
  }
}

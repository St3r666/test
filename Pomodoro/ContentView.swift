import SwiftUI

struct ContentView: View {
    @Environment(PomodoroTimer.self) private var timer
    @State private var now = Date.now
    @State private var showSettings = false
    @State private var finishCount = 0

    private let clock = Timer.publish(every: 0.25, on: .main, in: .common).autoconnect()

    var body: some View {
        NavigationStack {
            VStack(spacing: 32) {
                PhasePicker()

                ZStack {
                    ProgressRing(progress: timer.progress(at: now), color: timer.phase.color)
                    VStack(spacing: 8) {
                        Text(format(timer.remaining(at: now)))
                            .font(.system(size: 64, weight: .semibold, design: .rounded))
                            .monospacedDigit()
                            .contentTransition(.numericText(countsDown: true))
                        Text(subtitle)
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    }
                }
                .frame(width: 280, height: 280)
                .padding(.vertical, 8)

                Controls()

                RoundDots()

                Spacer(minLength: 0)

                Label("今日完成 \(timer.todayCount(at: now)) 个番茄", systemImage: "checkmark.seal.fill")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
            .padding(24)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(timer.phase.color.opacity(0.08).ignoresSafeArea())
            .animation(.easeInOut(duration: 0.4), value: timer.phase)
            .navigationTitle("番茄时钟")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("设置", systemImage: "gearshape") { showSettings = true }
                }
            }
            .sheet(isPresented: $showSettings) { SettingsView() }
        }
        .tint(timer.phase.color)
        .sensoryFeedback(.success, trigger: finishCount)
        .onReceive(clock) { date in
            now = date
            if timer.tick(now: date) { finishCount += 1 }
        }
    }

    private var subtitle: String {
        if timer.phase == .focus {
            return "第 \(timer.currentRound) / \(timer.roundsBeforeLongBreak) 个番茄"
        }
        return timer.isRunning ? "放松一下" : timer.phase.title
    }

    private func format(_ interval: TimeInterval) -> String {
        let total = Int(interval.rounded(.up))
        return String(format: "%02d:%02d", total / 60, total % 60)
    }
}

private struct PhasePicker: View {
    @Environment(PomodoroTimer.self) private var timer

    var body: some View {
        Picker("模式", selection: Binding(get: { timer.phase }, set: { timer.select($0) })) {
            ForEach(Phase.allCases) { Text($0.title).tag($0) }
        }
        .pickerStyle(.segmented)
    }
}

private struct ProgressRing: View {
    let progress: Double
    let color: Color

    var body: some View {
        ZStack {
            Circle().stroke(color.opacity(0.15), lineWidth: 18)
            Circle()
                .trim(from: 0, to: progress)
                .stroke(color, style: StrokeStyle(lineWidth: 18, lineCap: .round))
                .rotationEffect(.degrees(-90))
                .animation(.linear(duration: 0.25), value: progress)
        }
    }
}

private struct Controls: View {
    @Environment(PomodoroTimer.self) private var timer

    var body: some View {
        HStack(spacing: 28) {
            CircleButton(systemImage: "arrow.counterclockwise", label: "重置") { timer.reset() }

            Button {
                timer.toggle()
            } label: {
                Image(systemName: timer.isRunning ? "pause.fill" : "play.fill")
                    .font(.system(size: 34, weight: .bold))
                    .foregroundStyle(.white)
                    .frame(width: 88, height: 88)
                    .background(timer.phase.color, in: Circle())
                    .shadow(color: timer.phase.color.opacity(0.4), radius: 12, y: 6)
            }
            .accessibilityLabel(timer.isRunning ? "暂停" : "开始")
            .sensoryFeedback(.impact, trigger: timer.isRunning)

            CircleButton(systemImage: "forward.end.fill", label: "跳过") { timer.skip() }
        }
    }
}

private struct CircleButton: View {
    let systemImage: String
    let label: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: systemImage)
                .font(.system(size: 20, weight: .semibold))
                .frame(width: 56, height: 56)
                .background(.thinMaterial, in: Circle())
        }
        .accessibilityLabel(label)
    }
}

private struct RoundDots: View {
    @Environment(PomodoroTimer.self) private var timer

    var body: some View {
        let done = timer.completedInCycle % timer.roundsBeforeLongBreak
        let filled = timer.phase == .longBreak ? timer.roundsBeforeLongBreak : done
        HStack(spacing: 10) {
            ForEach(0..<timer.roundsBeforeLongBreak, id: \.self) { index in
                Circle()
                    .fill(index < filled ? Phase.focus.color : Color.secondary.opacity(0.25))
                    .frame(width: 12, height: 12)
            }
        }
        .accessibilityElement()
        .accessibilityLabel("本轮已完成 \(filled) 个番茄")
    }
}

#Preview {
    ContentView().environment(PomodoroTimer(scheduler: .none))
}

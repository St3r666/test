import SwiftUI

struct SettingsView: View {
    @Environment(PomodoroTimer.self) private var timer
    @Environment(\.dismiss) private var dismiss
    @State private var confirmReset = false

    var body: some View {
        @Bindable var timer = timer
        NavigationStack {
            Form {
                Section("时长（分钟）") {
                    Stepper("专注：\(timer.focusMinutes)", value: $timer.focusMinutes, in: 1...90)
                    Stepper("短休息：\(timer.shortBreakMinutes)", value: $timer.shortBreakMinutes, in: 1...30)
                    Stepper("长休息：\(timer.longBreakMinutes)", value: $timer.longBreakMinutes, in: 1...60)
                }
                Section {
                    Stepper("长休息间隔：\(timer.roundsBeforeLongBreak) 个番茄",
                            value: $timer.roundsBeforeLongBreak, in: 2...8)
                    Toggle("自动开始下一阶段", isOn: $timer.autoStartNext)
                } header: {
                    Text("循环")
                } footer: {
                    Text("修改时长会重置当前未开始或已暂停的计时。")
                }
                Section {
                    Button("清空今日统计", role: .destructive) { confirmReset = true }
                }
            }
            .navigationTitle("设置")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("完成") { dismiss() }
                }
            }
            .confirmationDialog("确定清空今日完成的番茄数？", isPresented: $confirmReset, titleVisibility: .visible) {
                Button("清空", role: .destructive) { timer.resetToday() }
            }
        }
        .presentationDetents([.medium, .large])
    }
}

import { CheckCheck, ChevronRight, Layers2, X } from "lucide-react";
import type { DailyScheduleResponse } from "@shared/index";
import { capacityLabel, planCapacity, type Availability } from "@/lib/plan-capacity";
import styles from "./plan-summary.module.css";

type Props = {
  schedule: DailyScheduleResponse;
  profile: Availability | null;
  parallelOnly: boolean;
  onParallel: () => void;
};

export function PlanSummary({ schedule, profile, parallelOnly, onParallel }: Props) {
  const parallel = schedule.scheduledTasks.filter((s) => s.task.isParallel);
  const upcoming = parallel.find((s) => s.task.status !== "verified");
  // Keep the summary neutral during profile hydration.
  const plan = planCapacity(schedule, profile ?? { weekdayAvailableMinutes: 0, weekendAvailableMinutes: 0 });
  const { total, completed, completionPct, plannedMinutes, capacityMinutes } = plan;
  const over = profile ? Math.max(0, plannedMinutes - capacityMinutes) : 0;
  const unplaced = schedule.summary.overloadMinutes;
  const fill = profile && capacityMinutes > 0 ? Math.min(100, plannedMinutes / capacityMinutes * 100) : over ? 100 : 0;
  return (
    <section className={styles.container} aria-label="排期概览">
      <div className={styles.summary}>
        <div className={styles.progress}>
          <div className={styles.caption}><CheckCheck size={16} aria-hidden />完成率</div>
          <div className={styles.score}>
            <strong>{completionPct}<small>%</small></strong>
            <span>{completed}/{total} 项</span>
          </div>
        </div>
        <div className={styles.focus} data-over={over > 0 || unplaced > 0}>
          <div className={styles.between}>
            <span className={styles.caption}>主线容量</span>
            <span className={styles.balance}>
              {profile ? capacityLabel(plan) : "同步中"}
            </span>
          </div>
          <div className={styles.track} role="progressbar" aria-label="主线容量占用"
            aria-valuenow={Math.round(fill)} aria-valuetext={`已排 ${plannedMinutes} 分钟，可用 ${capacityMinutes} 分钟`}>
            <div style={{ width: fill + "%" }} />
          </div>
          <div className={styles.numbers}>
            <span><b>{plannedMinutes}</b> / {profile ? capacityMinutes : "—"} 分钟</span>
            <span className={styles.detail}>已专注 {plan.actualFocusMinutes} 分钟</span>
          </div>
        </div>
        <button type="button" className={styles.parallel} disabled={!parallel.length && !parallelOnly}
          onClick={onParallel} aria-pressed={parallelOnly} aria-label={parallelOnly ? "显示全部任务" : "只看并行任务"}>
          <span className={styles.layers}><Layers2 size={18} aria-hidden /></span>
          <span className={styles.copy}>
            <span className={styles.parallelTitle}>并行 {parallel.length} 项
              {parallel.length > 0 && <span className={styles.detail}> · {plan.parallelMinutes} 分钟</span>}
            </span>
            <span className={styles.preview}>
              {parallelOnly ? "返回全部任务" : upcoming ? `${upcoming.startTime}  ${upcoming.task.title}` :
                parallel.length ? "已全部完成" : "不占主线容量"}
            </span>
          </span>
          {parallelOnly ? <X size={16} aria-hidden /> : parallel.length > 0 && <ChevronRight size={17} aria-hidden />}
        </button>
      </div>
    </section>
  );
}

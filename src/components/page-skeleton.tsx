import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

const calendarRows = Array.from({ length: 6 }, (_, row) => row)
const calendarCols = Array.from({ length: 7 }, (_, col) => col)
const chartBars = [52, 74, 44, 86, 63, 79, 58]

export function JournalSkeleton({ label }: { label: string }) {
  return (
    <div className="journal-grid" role="status" aria-busy="true" aria-label={label}>
      <span className="sr-only">{label}</span>
      <Card className="panel calendar-panel">
        <div className="skeleton-calendar-head">
          <Skeleton className="skeleton-nav-btn" />
          <Skeleton className="skeleton-caption" />
          <Skeleton className="skeleton-nav-btn" />
        </div>
        <div className="skeleton-weekdays">
          {calendarCols.map((col) => (
            <Skeleton key={col} className="skeleton-weekday" />
          ))}
        </div>
        <div className="skeleton-weeks">
          {calendarRows.map((row) => (
            <div key={row} className="skeleton-week">
              {calendarCols.map((col) => (
                <div key={col} className="skeleton-day-slot">
                  <Skeleton className="skeleton-day" />
                </div>
              ))}
            </div>
          ))}
        </div>
        <div className="calendar-footer">
          <Skeleton className="h-8 w-16 rounded-lg" />
          <Skeleton className="h-3.5 w-24 rounded-md" />
        </div>
      </Card>
      <Card className="panel entries-panel">
        <div className="panel-topline">
          <Skeleton className="h-3.5 w-24 rounded-md" />
          <Skeleton className="h-7 w-20 rounded-lg" />
        </div>
        <Skeleton className="mt-2 h-9 w-40 rounded-lg" />
        <Skeleton className="mt-2 h-4 w-44 rounded-md" />
        <Skeleton className="mt-5 min-h-36 flex-1 rounded-2xl" />
      </Card>
    </div>
  )
}

export function InsightsSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-busy="true" aria-label={label}>
      <span className="sr-only">{label}</span>
      <div className="page-heading insights-heading">
        <Skeleton className="h-11 w-40 rounded-xl" />
        <Skeleton className="h-12 w-full max-w-80 rounded-2xl sm:w-72" />
      </div>
      <Card className="panel insight-panel">
        <div className="insight-panel-head">
          <div>
            <Skeleton className="mb-2 h-3.5 w-24 rounded-md" />
            <Skeleton className="h-8 w-48 rounded-lg" />
          </div>
          <Skeleton className="h-9 w-56 max-w-full rounded-xl" />
        </div>
        <div className="mood-chart skeleton-bars">
          {chartBars.map((height, index) => (
            <Skeleton key={index} className="skeleton-bar" style={{ height: `${height}%` }} />
          ))}
        </div>
      </Card>
      <Card className="panel insight-panel">
        <div className="insight-panel-head">
          <div>
            <Skeleton className="mb-2 h-3.5 w-28 rounded-md" />
            <Skeleton className="h-8 w-44 rounded-lg" />
          </div>
          <Skeleton className="h-9 w-20 rounded-lg" />
        </div>
        <Skeleton className="h-36 w-full rounded-xl" />
        <div className="mosaic-footer">
          <Skeleton className="h-3.5 w-48 rounded-md" />
          <Skeleton className="h-3.5 w-24 rounded-md" />
        </div>
      </Card>
    </div>
  )
}

export function SettingsSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-busy="true" aria-label={label}>
      <span className="sr-only">{label}</span>
      <div className="page-heading">
        <Skeleton className="h-11 w-48 rounded-xl" />
      </div>
      <div className="settings-grid">
        <div className="settings-column">
          <Card className="panel settings-panel">
            <div className="skeleton-settings-head">
              <Skeleton className="size-10 rounded-xl" />
              <Skeleton className="h-6 w-36 rounded-lg" />
            </div>
            <div className="personalize-fields">
              <Skeleton className="h-11 w-full rounded-lg" />
              <Skeleton className="h-11 w-full rounded-lg" />
              <Skeleton className="col-span-full h-11 w-full rounded-xl" />
            </div>
          </Card>
          <Card className="panel settings-panel">
            <div className="skeleton-settings-head">
              <Skeleton className="size-10 rounded-xl" />
              <Skeleton className="h-6 w-40 rounded-lg" />
            </div>
            <Skeleton className="h-4 w-56 max-w-full rounded-md" />
            <Skeleton className="h-11 w-full rounded-xl" />
            <Skeleton className="h-11 w-full rounded-xl" />
          </Card>
          <Card className="panel settings-panel">
            <div className="skeleton-settings-head">
              <Skeleton className="size-10 rounded-xl" />
              <Skeleton className="h-6 w-28 rounded-lg" />
            </div>
            <Skeleton className="h-11 w-full rounded-lg" />
          </Card>
        </div>
        <div className="settings-column">
          <Card className="panel settings-panel">
            <div className="skeleton-settings-head">
              <Skeleton className="size-10 rounded-xl" />
              <Skeleton className="h-6 w-32 rounded-lg" />
            </div>
            <Skeleton className="h-5 w-full rounded-md" />
            <Skeleton className="h-4 w-64 max-w-full rounded-md" />
          </Card>
          <Card className="panel settings-panel">
            <div className="skeleton-settings-head">
              <Skeleton className="size-10 rounded-xl" />
              <Skeleton className="h-6 w-28 rounded-lg" />
            </div>
            <Skeleton className="h-4 w-56 max-w-full rounded-md" />
            <Skeleton className="h-10 w-32 rounded-lg" />
          </Card>
          <Card className="panel settings-panel">
            <div className="skeleton-settings-head">
              <Skeleton className="size-10 rounded-xl" />
              <Skeleton className="h-6 w-36 rounded-lg" />
            </div>
            <Skeleton className="h-4 w-60 max-w-full rounded-md" />
            <Skeleton className="h-10 w-36 rounded-lg" />
          </Card>
        </div>
      </div>
    </div>
  )
}

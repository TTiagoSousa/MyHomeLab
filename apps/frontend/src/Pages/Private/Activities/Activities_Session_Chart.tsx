import type { EChartsOption } from 'echarts';
import EChart from '../../../Components/Charts/EChart/EChart';
import { useChartColors } from '../../../Components/Charts/EChart/useChartColors';
import type { HealthSeriesKey } from '../../../Hooks/Activities/activityTypes';
import { clockOf, cssColor, SERIES_COLORS } from './activitiesFormat';

interface Activities_Session_Chart_Props {
  kind: HealthSeriesKey;
  label: string;
  unit: string;
  points: [number, number][];
  start: string;
  end: string;
  from: string;
  to: string;
  sessionLabel: string;
}

const Activities_Session_Chart = ({ kind, label, unit, points, start, end, from, to, sessionLabel }: Activities_Session_Chart_Props) => {
  const colors = useChartColors();
  const color = cssColor(...SERIES_COLORS[kind]);

  const option: EChartsOption = {
    grid: { left: 40, right: 16, top: 16, bottom: 28 },
    tooltip: {
      trigger: 'axis',
      backgroundColor: colors.panel,
      borderColor: colors.lineStrong,
      textStyle: { color: colors.text, fontSize: 12 },
      formatter: (params) => {
        const point = (params as unknown as { value: [number, number] }[])[0]?.value;
        return point ? `${clockOf(new Date(point[0]).toISOString())} · <b>${point[1]} ${unit}</b>` : '';
      },
    },
    xAxis: {
      type: 'time',
      min: Date.parse(from),
      max: Date.parse(to),
      axisLine: { lineStyle: { color: colors.line } },
      axisLabel: { color: colors.textFaint, fontSize: 10, formatter: (value: number) => clockOf(new Date(value).toISOString()) },
      splitLine: { show: false },
    },
    yAxis: {
      type: 'value',
      scale: true,
      splitLine: { lineStyle: { color: colors.line } },
      axisLabel: { color: colors.textFaint, fontSize: 10 },
    },
    series: [
      {
        name: label,
        type: 'line',
        smooth: true,
        showSymbol: points.length < 40,
        symbolSize: 5,
        data: points,
        lineStyle: { color, width: 2 },
        itemStyle: { color },
        areaStyle: { color: `${color}22` },
        markArea: {
          silent: true,
          itemStyle: { color: `${colors.accent}1f`, borderColor: `${colors.accent}66`, borderWidth: 1 },
          label: { color: colors.textSoft, fontSize: 10, position: 'insideTop' },
          data: [[{ name: sessionLabel, xAxis: Date.parse(start) }, { xAxis: Date.parse(end) }]],
        },
      },
    ],
  };

  return <EChart option={option} height={240} />;
};

export default Activities_Session_Chart;

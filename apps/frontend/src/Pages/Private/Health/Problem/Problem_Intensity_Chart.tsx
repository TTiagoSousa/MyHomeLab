import type { EChartsOption } from 'echarts';
import EChart from '../../../../Components/Charts/EChart/EChart';
import { useChartColors } from '../../../../Components/Charts/EChart/useChartColors';
import { formatShortDate } from '../Medical/medicalFormat';

interface Problem_Intensity_Chart_Props {
  name: string;
  points: { day: string; value: number }[];
}

const Problem_Intensity_Chart = ({ name, points }: Problem_Intensity_Chart_Props) => {
  const colors = useChartColors();
  const option: EChartsOption = {
    grid: { left: 28, right: 12, top: 12, bottom: 24 },
    tooltip: { trigger: 'axis' },
    xAxis: {
      type: 'category',
      data: points.map((point) => formatShortDate(point.day)),
      axisLabel: { color: colors.textFaint, fontSize: 11 },
      axisLine: { lineStyle: { color: colors.line } },
    },
    yAxis: {
      type: 'value',
      min: 0,
      max: 10,
      interval: 2,
      axisLabel: { color: colors.textFaint, fontSize: 11 },
      splitLine: { lineStyle: { color: colors.line } },
    },
    series: [
      {
        name,
        type: 'line',
        data: points.map((point) => point.value),
        smooth: true,
        symbolSize: 6,
        lineStyle: { color: colors.accent, width: 2 },
        itemStyle: { color: colors.accent },
      },
    ],
  };

  return <EChart option={option} height={200} />;
};

export default Problem_Intensity_Chart;

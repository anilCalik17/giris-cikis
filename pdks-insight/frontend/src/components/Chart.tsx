import { useEffect, useRef } from "react";
import * as echarts from "echarts/core";
import { BarChart, LineChart } from "echarts/charts";
import { GridComponent, LegendComponent, MarkLineComponent, TooltipComponent } from "echarts/components";
import { SVGRenderer } from "echarts/renderers";
import type { EChartsCoreOption } from "echarts/core";
import { echartsBase } from "@/lib/theme";

echarts.use([BarChart, LineChart, GridComponent, TooltipComponent, LegendComponent, MarkLineComponent, SVGRenderer]);

interface Props {
  option: EChartsCoreOption;
  height?: number;
  ariaLabel: string;
  onClick?: (p: { name: string; dataIndex: number; seriesName?: string }) => void;
}

export function Chart({ option, height = 260, ariaLabel, onClick }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const inst = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    if (!el.current) return;
    inst.current = echarts.init(el.current, undefined, { renderer: "svg" });
    const ro = new ResizeObserver(() => inst.current?.resize());
    ro.observe(el.current);
    return () => { ro.disconnect(); inst.current?.dispose(); };
  }, []);

  useEffect(() => {
    inst.current?.setOption({ ...echartsBase, ...option }, { notMerge: true });
  }, [option]);

  useEffect(() => {
    const c = inst.current;
    if (!c || !onClick) return;
    const h = (p: unknown) => onClick(p as { name: string; dataIndex: number; seriesName?: string });
    c.on("click", h);
    return () => { c.off("click", h); };
  }, [onClick]);

  return <div ref={el} role="img" aria-label={ariaLabel} style={{ width: "100%", height }} />;
}

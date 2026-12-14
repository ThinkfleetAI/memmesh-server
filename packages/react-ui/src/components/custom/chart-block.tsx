import React, { useMemo } from 'react';
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';

const DEFAULT_COLORS = [
  '#6366f1', // indigo
  '#22c55e', // green
  '#f59e0b', // amber
  '#ef4444', // red
  '#3b82f6', // blue
  '#a855f7', // purple
  '#ec4899', // pink
  '#14b8a6', // teal
  '#f97316', // orange
  '#06b6d4', // cyan
];

export interface ChartConfig {
  type: 'bar' | 'line' | 'area' | 'pie';
  title?: string;
  data: Record<string, unknown>[];
  xKey?: string;
  yKeys?: string[];
  colors?: string[];
  stacked?: boolean;
}

function inferKeys(data: Record<string, unknown>[]): {
  xKey: string;
  yKeys: string[];
} {
  if (!data || data.length === 0) return { xKey: '', yKeys: [] };
  const first = data[0];
  const keys = Object.keys(first);
  const numericKeys = keys.filter((k) => typeof first[k] === 'number');
  const stringKeys = keys.filter((k) => typeof first[k] === 'string');
  const xKey = stringKeys[0] ?? keys[0];
  const yKeys =
    numericKeys.length > 0
      ? numericKeys
      : keys.filter((k) => k !== xKey);
  return { xKey, yKeys };
}

export function parseChartConfig(raw: string): ChartConfig | null {
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.data || !Array.isArray(parsed.data)) return null;
    return parsed as ChartConfig;
  } catch {
    return null;
  }
}

interface ChartBlockProps {
  config: ChartConfig;
}

export const ChartBlock: React.FC<ChartBlockProps> = React.memo(
  ({ config }) => {
    const { data, type, stacked } = config;
    const colors = config.colors ?? DEFAULT_COLORS;

    const { xKey, yKeys } = useMemo(() => {
      if (config.xKey && config.yKeys && config.yKeys.length > 0) {
        return { xKey: config.xKey, yKeys: config.yKeys };
      }
      const inferred = inferKeys(data);
      return {
        xKey: config.xKey ?? inferred.xKey,
        yKeys:
          config.yKeys && config.yKeys.length > 0
            ? config.yKeys
            : inferred.yKeys,
      };
    }, [config, data]);

    if (!data || data.length === 0) {
      return (
        <div className="text-sm text-muted-foreground italic p-4">
          No chart data
        </div>
      );
    }

    const renderCartesian = () => {
      const ChartComponent =
        type === 'line' ? LineChart : type === 'area' ? AreaChart : BarChart;

      return (
        <ResponsiveContainer width="100%" height={300}>
          <ChartComponent data={data}>
            <CartesianGrid strokeDasharray="3 3" className="opacity-30" />
            <XAxis
              dataKey={xKey}
              tick={{ fontSize: 12 }}
              tickLine={false}
              axisLine={false}
            />
            <YAxis tick={{ fontSize: 12 }} tickLine={false} axisLine={false} />
            <Tooltip
              contentStyle={{
                borderRadius: '8px',
                fontSize: '12px',
                border: '1px solid hsl(var(--border))',
                background: 'hsl(var(--popover))',
                color: 'hsl(var(--popover-foreground))',
              }}
            />
            {yKeys.length > 1 && <Legend wrapperStyle={{ fontSize: '12px' }} />}
            {yKeys.map((key, i) => {
              const color = colors[i % colors.length];
              if (type === 'line') {
                return (
                  <Line
                    key={key}
                    type="monotone"
                    dataKey={key}
                    stroke={color}
                    strokeWidth={2}
                    dot={{ r: 3 }}
                    activeDot={{ r: 5 }}
                  />
                );
              }
              if (type === 'area') {
                return (
                  <Area
                    key={key}
                    type="monotone"
                    dataKey={key}
                    stroke={color}
                    fill={color}
                    fillOpacity={0.2}
                    stackId={stacked ? 'stack' : undefined}
                  />
                );
              }
              return (
                <Bar
                  key={key}
                  dataKey={key}
                  fill={color}
                  radius={[4, 4, 0, 0]}
                  stackId={stacked ? 'stack' : undefined}
                />
              );
            })}
          </ChartComponent>
        </ResponsiveContainer>
      );
    };

    const renderPie = () => {
      const valueKey = yKeys[0] ?? 'value';
      return (
        <ResponsiveContainer width="100%" height={300}>
          <PieChart>
            <Pie
              data={data}
              dataKey={valueKey}
              nameKey={xKey}
              cx="50%"
              cy="50%"
              outerRadius={100}
              innerRadius={40}
              paddingAngle={2}
              label={({ name, percent }) =>
                `${name} ${(percent * 100).toFixed(0)}%`
              }
              labelLine={{ strokeWidth: 1 }}
            >
              {data.map((_, i) => (
                <Cell
                  key={`cell-${i}`}
                  fill={colors[i % colors.length]}
                />
              ))}
            </Pie>
            <Tooltip
              contentStyle={{
                borderRadius: '8px',
                fontSize: '12px',
                border: '1px solid hsl(var(--border))',
                background: 'hsl(var(--popover))',
                color: 'hsl(var(--popover-foreground))',
              }}
            />
            <Legend wrapperStyle={{ fontSize: '12px' }} />
          </PieChart>
        </ResponsiveContainer>
      );
    };

    return (
      <div className="my-3 rounded-lg border bg-card p-4">
        {config.title && (
          <h4 className="text-sm font-medium mb-3">{config.title}</h4>
        )}
        {type === 'pie' ? renderPie() : renderCartesian()}
      </div>
    );
  },
);

ChartBlock.displayName = 'ChartBlock';

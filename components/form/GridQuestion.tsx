"use client";

export function GridQuestion({
  rows,
  values,
  onChange,
  lowLabel,
  highLabel,
}: {
  rows: readonly string[];
  values: Record<string, number | undefined>;
  onChange: (rowName: string, score: number) => void;
  lowLabel: string;
  highLabel: string;
}) {
  return (
    <div className="grid-question">
      <div className="grid-question__scale-legend">
        <span>1 = {lowLabel}</span>
        <span>5 = {highLabel}</span>
      </div>
      <table className="grid-table">
        <thead>
          <tr>
            <th scope="col" aria-label="Poet" />
            {[1, 2, 3, 4, 5].map((col) => (
              <th key={col} scope="col">
                {col}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((rowName, rIdx) => {
            const groupName = `grid-row-${rIdx}`;
            return (
              <tr key={rowName}>
                <th scope="row">{rowName}</th>
                {[1, 2, 3, 4, 5].map((col) => {
                  const id = `${groupName}-${col}`;
                  return (
                    <td key={col}>
                      <label htmlFor={id} className="grid-radio-label">
                        <span className="grid-radio-num" aria-hidden="true">
                          {col}
                        </span>
                        <input
                          id={id}
                          type="radio"
                          name={groupName}
                          value={String(col)}
                          checked={values[rowName] === col}
                          onChange={() => onChange(rowName, col)}
                          aria-label={`${rowName}: ${col}`}
                        />
                      </label>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

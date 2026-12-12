const stages = [
  {
    label: "Employer",
    icon: <path d="M4 35h32M8 35V6h17v29m0-19h7v19M13 12h2m4 0h1m-7 6h2m4 0h1m-7 6h2m4 0h1m-6 11v-6h5v6" />,
  },
  {
    label: "Vesting contract",
    icon: (
      <>
        <rect x="5" y="5" width="30" height="30" rx="5" />
        <circle cx="20" cy="20" r="10" />
        <path d="M20 14v6l5 3M4 12v3m0 10v3" />
      </>
    ),
  },
  {
    label: "Payslip",
    icon: <path d="M7 4h26v32l-4-3-5 3-4-3-4 3-5-3-4 3ZM13 11h14m-14 6h9m-9 9h3m4 0h7" />,
  },
  {
    label: "Market",
    icon: <path d="M5 15 9 6h22l4 9a5 5 0 0 1-10 0 5 5 0 0 1-10 0 5 5 0 0 1-10 0Zm10 0 2-9m8 9-2-9M8 20v14h24V20M15 34V24h10v10" />,
  },
];

export const PaymentFlow = () => (
  <ol className="flow" aria-label="Payment flow">
    {stages.map(({ label, icon }, index) => (
      <li key={label}>
        <svg className="flow-icon" viewBox="0 0 40 40" aria-hidden="true">
          {icon}
        </svg>
        {label}
        {index < stages.length - 1 && (
          <div className="connector" aria-hidden="true">
            <svg width="100%" height="16">
              <line x2="100%" y1="8" y2="8" stroke="currentColor" strokeDasharray="4 4" />
              <svg x="100%" overflow="visible">
                <path d="M-8 2l6 6-6 6" stroke="currentColor" strokeWidth="2" fill="none" />
              </svg>
            </svg>
            <span className="token">
              <svg width="22" height="22" viewBox="0 0 22 22">
                <circle cx="11" cy="11" r="11" fill="currentColor" />
                <path d="M11 5a6 6 0 1 1-6 6" stroke="var(--on-green)" strokeWidth="2.5" strokeLinecap="round" fill="none" />
              </svg>
            </span>
          </div>
        )}
      </li>
    ))}
  </ol>
);

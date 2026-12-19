import { Chart, registerables } from 'chart.js';

Chart.register(...registerables);
Chart.defaults.color = 'white';

export { Bar, Chart, Line } from 'react-chartjs-2';

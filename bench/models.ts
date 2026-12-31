type Run = (v: Float64Array) => number;
type Model = {
  name: string;
  direct: Run;
  prepare: (params: Float64Array) => Run;
};
const end = 196;
export const models: Model[] = [
  {
    name: "Weighted channels",
    direct(v) {
      let sum = 0;
      for (let i = 4; i < end; i += 3)
        sum += v[i] * (1 + v[i + 1]) * v[i + 2] * v[((i - 4) / 3) % 4];
      return sum;
    },
    prepare(p) {
      const w = new Float64Array(4);
      for (let i = 4; i < end; i += 3)
        w[((i - 4) / 3) % 4] += p[i] * (1 + p[i + 1]) * p[i + 2];
      return (v) => w[0] * v[0] + w[1] * v[1] + w[2] * v[2] + w[3] * v[3];
    },
  },
  {
    name: "Damped harmonics",
    direct(v) {
      let sum = 0;
      for (let i = 4; i < end; i += 3)
        sum +=
          v[i] *
          Math.exp(-v[i + 1] * v[i + 2]) *
          Math.cos(v[0] * ((((i - 4) / 3) % 4) + 1));
      return sum;
    },
    prepare(p) {
      const w = new Float64Array(4);
      for (let i = 4; i < end; i += 3)
        w[((i - 4) / 3) % 4] += p[i] * Math.exp(-p[i + 1] * p[i + 2]);
      return (v) =>
        w[0] * Math.cos(v[0]) +
        w[1] * Math.cos(v[0] * 2) +
        w[2] * Math.cos(v[0] * 3) +
        w[3] * Math.cos(v[0] * 4);
    },
  },
  {
    name: "Piecewise score",
    direct(v) {
      let sum = 0;
      for (let i = 4; i < end; i += 3)
        sum +=
          v[i] *
          (1 + v[i + 1]) *
          v[i + 2] *
          v[0] *
          (v[1] >= 0.5 ? 1 + v[2] : 1);
      return sum;
    },
    prepare(p) {
      let w = 0;
      for (let i = 4; i < end; i += 3) w += p[i] * (1 + p[i + 1]) * p[i + 2];
      return (v) => w * v[0] * (v[1] >= 0.5 ? 1 + v[2] : 1);
    },
  },
  {
    name: "Distinct thresholds",
    direct(v) {
      let sum = 0;
      for (let i = 4; i < end; i += 3)
        sum += v[i] * v[i + 1] * Math.max(0, v[0] - v[i + 2]);
      return sum;
    },
    prepare(p) {
      const w = new Float64Array(128);
      for (let i = 4, j = 0; i < end; i += 3, j += 2) {
        w[j] = p[i] * p[i + 1];
        w[j + 1] = p[i + 2];
      }
      return (v) => {
        let sum = 0;
        for (let j = 0; j < 128; j += 2)
          sum += w[j] * Math.max(0, v[0] - w[j + 1]);
        return sum;
      };
    },
  },
];

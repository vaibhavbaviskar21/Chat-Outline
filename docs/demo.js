const examples = [
  ['Compare clustering methods.', 'K-means vs. DBSCAN', 'K-means groups points around a fixed number of centroids. DBSCAN groups dense regions and can mark sparse points as noise.', 'Good exam answer: compare assumptions, cluster shape, and outliers.'],
  ['Explain DBSCAN.', 'Core points and noise', 'A core point has enough neighboring points within a chosen radius. DBSCAN expands clusters from core points and leaves isolated points as noise.', 'Remember the parameters: neighborhood radius and minimum points.'],
  ['Review decision trees.', 'Choosing a split', 'A decision tree splits the data to make each child node more homogeneous. Classification trees commonly use Gini impurity or information gain.', 'Practice: calculate the weighted impurity of a proposed split.'],
];

const buttons = document.querySelectorAll('[data-question]');
const fields = ['demo-prompt', 'demo-heading', 'demo-detail', 'demo-tip'].map(id => document.getElementById(id));

for (const button of buttons) {
  button.addEventListener('click', () => {
    for (const option of buttons) option.setAttribute('aria-pressed', String(option === button));
    const example = examples[Number(button.dataset.question)];
    for (const [index, field] of fields.entries()) field.textContent = example[index];
  });
}

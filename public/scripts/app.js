document.addEventListener('DOMContentLoaded', () => {
  const revealItems = [...document.querySelectorAll('[data-reveal]')];

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target); 
        }
      });
    },
    { threshold: 0.10 } 
  );

  revealItems.forEach((item, index) => {
    item.style.transitionDelay = `${index * 60}ms`;
    observer.observe(item);
  });
});
// imageWrapper.ts - ULTIMATE FIX (completely stops infinite loop)

let isInitialized = false;
let wrappedImages = new WeakSet<HTMLImageElement>();
let isWrapping = false; // Lock to prevent concurrent wrapping

export function enableImageWrapper() {
  if (isInitialized) {
    console.log('⚠️ Image wrapper already initialized');
    return;
  }
  
  isInitialized = true;
  let wrapperCount = 0;
  
  const wrapImage = (img: HTMLImageElement) => {
    // CRITICAL: Triple check to prevent infinite loop
    if (wrappedImages.has(img)) {
      return;
    }
    
    // Check if parent is already wrapper
    if (img.parentElement?.classList.contains("ez-image-wrapper")) {
      wrappedImages.add(img);
      return;
    }

    // Skip if not loaded
    if (!img.complete || img.naturalHeight === 0) {
      img.addEventListener('load', () => wrapImage(img), { once: true });
      return;
    }

    try {
      // Mark IMMEDIATELY before any DOM changes
      wrappedImages.add(img);
      
      // Create wrapper
      const wrapper = document.createElement("div");
      wrapper.className = "ez-image-wrapper";
      wrapper.setAttribute('data-wrapped', 'true'); // Extra marker
      wrapper.style.width = (img.naturalWidth || img.width || 300) + 'px';

      // Insert wrapper
      const parent = img.parentElement;
      if (!parent) {
        wrappedImages.delete(img);
        return;
      }
      
      parent.insertBefore(wrapper, img);
      wrapper.appendChild(img);

      // Add handles
      const corners = ['tl', 'tr', 'bl', 'br'];
      corners.forEach((corner) => {
        const handle = document.createElement("div");
        handle.className = `ez-image-handle ${corner}`;
        wrapper.appendChild(handle);
      });
      
      wrapperCount++;
      console.log(`✅ Image ${wrapperCount} wrapped`);
    } catch (error) {
      console.error('Error wrapping image:', error);
      wrappedImages.delete(img);
    }
  };

  const processImages = () => {
    // Prevent concurrent processing
    if (isWrapping) {
      console.log('⏭️ Already processing, skipping...');
      return;
    }
    
    isWrapping = true;
    
    try {
      const prosemirror = document.querySelector('.ProseMirror');
      if (!prosemirror) {
        isWrapping = false;
        return;
      }
      
      // Get all images that are NOT already inside wrappers
      const allImages = prosemirror.querySelectorAll('img:not(.ez-image-wrapper img)');
      
      allImages.forEach((imgEl) => {
        const img = imgEl as HTMLImageElement;
        // Triple check
        if (!wrappedImages.has(img) && !img.parentElement?.classList.contains('ez-image-wrapper')) {
          wrapImage(img);
        }
      });
    } finally {
      isWrapping = false;
    }
  };

  // Initial run
  console.log('🔧 Image wrapper enabled');
  setTimeout(processImages, 100);

  // SUPER AGGRESSIVE FILTERING - only trigger on actual IMG additions
  const proseMirror = document.querySelector('.ProseMirror');
  if (proseMirror) {
    let debounceTimer: number;
    
    const observer = new MutationObserver((mutations) => {
      // Check if ANY new IMG tags were added (not DIVs, not wrappers)
      let hasNewImages = false;
      
      for (const mutation of mutations) {
        if (mutation.type !== 'childList') continue;
        
        for (const node of mutation.addedNodes) {
          // ONLY trigger for actual IMG elements
          if (node.nodeName === 'IMG') {
            const img = node as HTMLImageElement;
            // And only if not already wrapped
            if (!wrappedImages.has(img)) {
              hasNewImages = true;
              break;
            }
          }
        }
        if (hasNewImages) break;
      }
      
      if (!hasNewImages) {
        return; // STOP HERE - ignore all wrapper/div additions
      }
      
      console.log('🖼️ New image detected, processing...');
      clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(processImages, 500);
    });

    observer.observe(proseMirror, {
      childList: true,
      subtree: true,
    });
  }
}

export function enableImageResize() {
  if ((window as any).__imageResizeEnabled) {
    return;
  }
  (window as any).__imageResizeEnabled = true;

  document.addEventListener("mousedown", (e: MouseEvent) => {
    const target = e.target as HTMLElement;

    if (!target.classList.contains('ez-image-handle')) return;

    const wrapper = target.closest(".ez-image-wrapper") as HTMLElement;
    if (!wrapper) return;

    const img = wrapper.querySelector('img') as HTMLImageElement;
    if (!img) return;

    e.preventDefault();
    e.stopPropagation();

    const startX = e.clientX;
    const startWidth = wrapper.offsetWidth;
    const aspectRatio = img.naturalWidth / img.naturalHeight;

    const corner = target.className.split(' ').find(c => ['tl', 'tr', 'bl', 'br'].includes(c));
    
    wrapper.classList.add('resizing');
    
    const cursors: { [key: string]: string } = {
      'tl': 'nw-resize',
      'tr': 'ne-resize',
      'bl': 'sw-resize',
      'br': 'se-resize'
    };
    document.body.style.cursor = cursors[corner || 'br'];

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const deltaX = moveEvent.clientX - startX;
      let newWidth = startWidth;
      
      if (corner === 'br' || corner === 'tr') {
        newWidth = Math.max(100, startWidth + deltaX);
      } else if (corner === 'bl' || corner === 'tl') {
        newWidth = Math.max(100, startWidth - deltaX);
      }
      
      const newHeight = newWidth / aspectRatio;
      
      wrapper.style.width = newWidth + 'px';
      img.style.width = newWidth + 'px';
      img.style.height = newHeight + 'px';
    };

    const handleMouseUp = () => {
      wrapper.classList.remove('resizing');
      document.body.style.cursor = '';
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  });
}

// Helper to trigger wrapping manually (e.g., right after inserting an image programmatically)
export function forceWrapImagesNow() {
  // Reuse internal logic: find any unwrapped images and wrap them
  const prosemirror = document.querySelector('.ProseMirror');
  if (!prosemirror) return;
  const imgs = prosemirror.querySelectorAll('img:not(.ez-image-wrapper img)');
  imgs.forEach((imgEl) => {
    const img = imgEl as HTMLImageElement;
    if (img.parentElement?.classList.contains('ez-image-wrapper')) return;
    // Simulate minimal wrapper creation
    const wrapper = document.createElement('div');
    wrapper.className = 'ez-image-wrapper';
    wrapper.style.width = (img.naturalWidth || img.width || 300) + 'px';
    img.parentElement?.insertBefore(wrapper, img);
    wrapper.appendChild(img);
    const corners = ['tl', 'tr', 'bl', 'br'];
    corners.forEach((corner) => {
      const handle = document.createElement('div');
      handle.className = `ez-image-handle ${corner}`;
      wrapper.appendChild(handle);
    });
  });
}

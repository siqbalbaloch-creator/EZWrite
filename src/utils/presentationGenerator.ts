// presentationGenerator_ROBUST.ts - ALWAYS creates slides
import PptxGenJS from 'pptxgenjs';
import { aiProvider, getCurrentProvider } from '../Services/aiProvider';

interface SlideData {
  title: string;
  content: string[];
}

interface PresentationResult {
  pptx: PptxGenJS;
  slideCount: number;
  method: 'headings' | 'ai-extraction' | 'paragraph-chunking';
}

interface PresentationOptions {
  title?: string;
  author?: string;
}

export async function generatePresentation(
  htmlContent: string,
  options: PresentationOptions = {}
): Promise<PresentationResult> {
  const {
    title = 'Presentation',
    author = 'EZWrite'
  } = options;

  console.log('📊 Starting presentation generation...');

  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlContent, 'text/html');
  
  const fullText = doc.body.textContent || '';
  if (fullText.trim().length < 100) {
    throw new Error('Document too short (minimum 100 characters)');
  }

  console.log(`📝 Document: ${fullText.length} characters`);

  let slides: SlideData[];
  let method: 'headings' | 'ai-extraction' | 'paragraph-chunking';

  // METHOD 1: Try extracting from headings
  slides = extractFromHeadings(doc, title);
  
  if (slides.length >= 3) {
    method = 'headings';
    console.log(`✅ Extracted ${slides.length} slides from headings`);
  } else {
    console.log('⚠️ Not enough headings, trying AI extraction...');
    
    // METHOD 2: Try AI extraction
    try {
      const aiSlides = await extractWithAI(fullText, title);
      if (aiSlides && aiSlides.length >= 3) {
        slides = aiSlides;
        method = 'ai-extraction';
        console.log(`✅ AI extracted ${slides.length} slides`);
      } else {
        throw new Error('AI didnt return enough slides');
      }
    } catch (error) {
      console.warn('⚠️ AI extraction failed:', error);
      
      // METHOD 3: Fallback - chunk paragraphs
      slides = extractFromParagraphs(doc, title);
      method = 'paragraph-chunking';
      console.log(`✅ Created ${slides.length} slides from paragraphs`);
    }
  }

  // Create PowerPoint
  const pptx = createPowerPoint(slides, title, author);

  console.log(`🎉 Presentation complete: ${slides.length} slides (${method})`);

  return {
    pptx,
    slideCount: slides.length,
    method
  };
}

/**
 * METHOD 1: Extract slides from headings
 */
function extractFromHeadings(doc: Document, title: string): SlideData[] {
  const slides: SlideData[] = [{ title, content: [] }];

  // Find all headings
  const headings = doc.querySelectorAll('h1, h2, h3');
  console.log(`📌 Found ${headings.length} headings`);

  headings.forEach((heading, index) => {
    const headingText = heading.textContent?.trim() || '';
    if (!headingText) return;

    const content: string[] = [];
    
    // Get content between this heading and next
    let current = heading.nextElementSibling;
    const nextHeading = headings[index + 1];
    
    while (current && current !== nextHeading) {
      // Paragraphs
      if (current.matches('p')) {
        const text = current.textContent?.trim();
        if (text && text.length > 15 && text.length < 300) {
          content.push(text);
        }
      }
      
      // Lists
      if (current.matches('ul, ol')) {
        const items = Array.from(current.querySelectorAll('li'));
        items.forEach((li) => {
          const text = li.textContent?.trim();
          if (text && text.length < 250) {
            content.push(text);
          }
        });
      }

      current = current.nextElementSibling;
    }

    // Only add if has content
    if (content.length > 0) {
      slides.push({
        title: headingText,
        content: content.slice(0, 6)
      });
    } else {
      // Add heading even without content
      slides.push({
        title: headingText,
        content: ['[Content to be added]']
      });
    }
  });

  return slides;
}

/**
 * METHOD 2: Extract with AI
 */
async function extractWithAI(fullText: string, title: string): Promise<SlideData[] | null> {
  const prompt = `Extract main topics from this document and create presentation slides.

Return ONLY valid JSON array:
[
  {"title":"${title}","content":[]},
  {"title":"Topic 1","content":["point 1","point 2","point 3"]},
  {"title":"Topic 2","content":["point A","point B","point C"]}
]

Rules:
- Create 6-10 slides
- First slide: empty content
- Other slides: 3-5 points each
- Extract real content from document

Document:
${fullText.substring(0, 3500)}

Return ONLY the JSON array.`;

  try {
    const result = await aiProvider.executeCommand(prompt, '');
    
    if (!result.success || !result.newContent) {
      return null;
    }

    let jsonText = result.newContent
      .replace(/```json\n?/g, '')
      .replace(/```\n?/g, '')
      .trim();

    const jsonMatch = jsonText.match(/\[\s*\{[\s\S]*\}\s*\]/);
    if (!jsonMatch) {
      return null;
    }

    const slides = JSON.parse(jsonMatch[0]);
    
    if (Array.isArray(slides) && slides.length >= 3) {
      return slides.filter(slide => 
        slide && 
        typeof slide.title === 'string' && 
        Array.isArray(slide.content)
      );
    }

    return null;
  } catch (error) {
    console.error('AI extraction error:', error);
    return null;
  }
}

/**
 * METHOD 3: Extract from paragraphs (fallback)
 */
function extractFromParagraphs(doc: Document, title: string): SlideData[] {
  const slides: SlideData[] = [{ title, content: [] }];

  // Get all meaningful paragraphs
  const paragraphs = Array.from(doc.querySelectorAll('p'))
    .map(p => p.textContent?.trim())
    .filter(text => text && text.length > 30 && text.length < 400);

  console.log(`📝 Found ${paragraphs.length} paragraphs`);

  // Group into slides (4-5 points per slide)
  for (let i = 0; i < paragraphs.length; i += 4) {
    const chunk = paragraphs.slice(i, i + 4);
    if (chunk.length > 0) {
      slides.push({
        title: `Section ${Math.floor(i / 4) + 1}`,
        content: chunk
      });
    }
  }

  // If still not enough, try to extract from lists
  if (slides.length < 4) {
    const listItems = Array.from(doc.querySelectorAll('li'))
      .map(li => li.textContent?.trim())
      .filter(text => text && text.length < 200);

    if (listItems.length > 0) {
      for (let i = 0; i < listItems.length; i += 5) {
        const chunk = listItems.slice(i, i + 5);
        slides.push({
          title: `Key Points ${Math.floor(i / 5) + 1}`,
          content: chunk
        });
      }
    }
  }

  return slides.slice(0, 15); // Max 15 slides
}

/**
 * Create PowerPoint
 */
function createPowerPoint(
  slides: SlideData[],
  title: string,
  author: string
): PptxGenJS {
  const pptx = new PptxGenJS();
  
  pptx.author = author;
  pptx.title = title;
  pptx.layout = 'LAYOUT_16x9';

  const colors = {
    primary: '2E5090',
    text: '1a1a1a',
    white: 'FFFFFF',
    gray: 'CCCCCC'
  };

  slides.forEach((slideData, index) => {
    const slide = pptx.addSlide();

    if (index === 0) {
      // Title slide
      slide.background = { fill: colors.primary };

      slide.addText(slideData.title, {
        x: 0.5,
        y: '35%',
        w: '90%',
        h: 1.5,
        fontSize: 48,
        bold: true,
        color: colors.white,
        align: 'center'
      } as any);

      slide.addText(`Presented by ${author}`, {
        x: 0.5,
        y: '60%',
        w: '90%',
        h: 0.5,
        fontSize: 18,
        color: colors.gray,
        align: 'center'
      } as any);

    } else {
      // Content slide
      slide.background = { fill: colors.white };

      // Header
      slide.addShape(pptx.ShapeType.rect, {
        x: 0,
        y: 0,
        w: '100%',
        h: 0.8,
        fill: { color: colors.primary }
      } as any);

      slide.addText(slideData.title, {
        x: 0.5,
        y: 0.15,
        w: '90%',
        h: 0.5,
        fontSize: 32,
        bold: true,
        color: colors.white
      } as any);

      // Content
      if (slideData.content && slideData.content.length > 0) {
        const bullets = slideData.content.map(text => {
          const cleaned = text.replace(/^[-•*]\s*/, '').trim();
          return cleaned.length > 180 ? cleaned.substring(0, 177) + '...' : cleaned;
        });

        const bulletOptions: any[] = bullets.map(text => ({
          text,
          options: { bullet: true, breakLine: true }
        }));

        slide.addText(bulletOptions as any, {
          x: 1,
          y: 1.5,
          w: '85%',
          h: 4.5,
          fontSize: 20,
          color: colors.text,
          valign: 'top'
        } as any);
      }

      // Footer
      slide.addText(`${index}`, {
        x: '90%',
        y: '92%',
        w: '8%',
        h: 0.3,
        fontSize: 12,
        color: '666666',
        align: 'right'
      } as any);
    }
  });

  return pptx;
}

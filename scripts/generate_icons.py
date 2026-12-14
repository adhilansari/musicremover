import os
import math
from PIL import Image, ImageDraw, ImageFont

def create_purestem_icon(size=512, is_maskable=False):
    # Render at 4x supersampling for high fidelity and smooth curves
    supersample = 4
    render_size = size * supersample
    
    # Transparent canvas
    img = Image.new("RGBA", (render_size, render_size), (0, 0, 0, 0))
    center = render_size / 2
    
    # Safe area margin for maskable icons (Android requires 16% safe zone padding)
    margin = render_size * (0.16 if is_maskable else 0.04)
    radius = (render_size / 2) - margin
    
    # 1. Base Squircle / Rounded Backdrop
    corner_radius = radius * 0.45
    box = [center - radius, center - radius, center + radius, center + radius]
    
    bg_img = Image.new("RGBA", (render_size, render_size), (0, 0, 0, 0))
    bg_draw = ImageDraw.Draw(bg_img)
    
    # Draw rounded squircle
    bg_draw.rounded_rectangle(box, radius=corner_radius, fill=(9, 12, 19, 255))
    
    # Inner border / subtle glow
    border_width = int(supersample * 2.5)
    bg_draw.rounded_rectangle(box, radius=corner_radius, outline=(139, 92, 246, 80), width=border_width)
    
    img = Image.alpha_composite(img, bg_img)
    draw = ImageDraw.Draw(img)
    
    # 2. Glowing Ambient Audio Wave Circles in Background
    for ring_r, alpha in [(radius * 0.78, 25), (radius * 0.62, 35)]:
        ring_box = [center - ring_r, center - ring_r, center + ring_r, center + ring_r]
        draw.ellipse(ring_box, outline=(124, 58, 237, alpha), width=int(supersample * 1.5))
    
    # 3. Modern Minimal Art Audio Stems Waveform
    bar_height_factors = [0.28, 0.48, 0.72, 0.95, 0.72, 0.48, 0.28]
    bar_count = len(bar_height_factors)
    bar_width = radius * 0.10
    bar_gap = radius * 0.075
    total_width = (bar_count * bar_width) + ((bar_count - 1) * bar_gap)
    start_x = center - (total_width / 2)
    max_h = radius * 0.95
    
    # Colors for each bar (Smooth transition from Cyan -> Indigo -> Violet -> Fuchsia)
    colors = [
        (6, 182, 212),    # Cyan
        (59, 130, 246),   # Blue
        (99, 102, 241),   # Indigo
        (168, 85, 247),   # Violet (Center Vocal Peak)
        (139, 92, 246),   # Brand Violet
        (192, 38, 211),   # Purple
        (236, 72, 153),   # Fuchsia
    ]
    
    for i, factor in enumerate(bar_height_factors):
        bx = start_x + (i * (bar_width + bar_gap))
        h = max_h * factor
        by = center - (h / 2)
        r, g, b = colors[i]
        
        # Pill bar
        bar_box = [bx, by, bx + bar_width, by + h]
        bar_corner = bar_width / 2
        draw.rounded_rectangle(bar_box, radius=bar_corner, fill=(r, g, b, 245))
        
        # Highlight top cap
        cap_h = bar_width * 0.7
        draw.ellipse([bx + bar_width * 0.15, by + bar_width * 0.1, bx + bar_width * 0.85, by + cap_h], fill=(255, 255, 255, 140))
    
    # 4. Central Horizontal Harmonic Pure Sound Sine Wave overlay
    points = []
    wave_width = total_width * 1.15
    wave_start_x = center - (wave_width / 2)
    step_count = 100
    for s in range(step_count + 1):
        px = wave_start_x + (s / step_count) * wave_width
        rel_x = (s / step_count) * 2 * math.pi
        py = center + math.sin(rel_x * 2) * (radius * 0.18)
        points.append((px, py))
        
    for idx in range(len(points) - 1):
        x1, y1 = points[idx]
        x2, y2 = points[idx + 1]
        draw.line([x1, y1, x2, y2], fill=(255, 255, 255, 210), width=int(supersample * 3.5))

    # Downsample with Lanczos filter for razor-sharp, ultra-clean anti-aliasing
    final_img = img.resize((size, size), Image.Resampling.LANCZOS)
    return final_img

def _load_font(size: int, bold: bool = False):
    candidates = (
        ["C:/Windows/Fonts/segoeuib.ttf", "C:/Windows/Fonts/arialbd.ttf", "DejaVuSans-Bold.ttf"]
        if bold
        else ["C:/Windows/Fonts/segoeui.ttf", "C:/Windows/Fonts/arial.ttf", "DejaVuSans.ttf"]
    )
    for path in candidates:
        try:
            return ImageFont.truetype(path, size)
        except OSError:
            continue
    return ImageFont.load_default()


def create_og_cover(width: int = 1200, height: int = 630):
    """Creates a clean light-studio 1200x630 Open Graph / Twitter preview card."""
    img = Image.new("RGBA", (width, height), (248, 247, 252, 255))
    draw = ImageDraw.Draw(img)

    # Soft top/bottom gradient wash
    for y in range(height):
        t = y / max(height - 1, 1)
        r = int(252 - 12 * t)
        g = int(250 - 6 * t)
        b = int(255 - 4 * t)
        draw.line([(0, y), (width, y)], fill=(r, g, b, 255))

    # Ambient soft glows
    glow = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glow)
    gdraw.ellipse([-120, -140, 480, 460], fill=(139, 92, 246, 36))
    gdraw.ellipse([760, -80, 1340, 480], fill=(14, 165, 233, 30))
    gdraw.ellipse([360, 320, 960, 760], fill=(236, 72, 153, 22))
    img = Image.alpha_composite(img, glow)
    draw = ImageDraw.Draw(img)

    # Subtle dot grid
    for gx in range(32, width, 34):
        for gy in range(28, height, 34):
            draw.ellipse([gx - 1, gy - 1, gx + 1, gy + 1], fill=(109, 40, 217, 28))

    # Centered glassmorphic card
    card_box = [70, 68, width - 70, height - 68]
    draw.rounded_rectangle(card_box, radius=36, fill=(255, 255, 255, 235), outline=(221, 214, 254, 255), width=2)

    # App icon
    app_icon = create_purestem_icon(108, is_maskable=False)
    img.alpha_composite(app_icon, (130, 128))

    title_font = _load_font(56, bold=True)
    brand_font = _load_font(34, bold=True)
    sub_font = _load_font(25, bold=False)
    pill_font = _load_font(20, bold=True)

    # Brand text
    draw.text((258, 154), "PureStem", font=brand_font, fill=(15, 23, 42, 255))
    draw.text((258, 198), "purestem.infivva.com", font=pill_font, fill=(109, 40, 217, 255))

    # Main headline
    draw.text((130, 275), "Love the Song.", font=title_font, fill=(15, 23, 42, 255))
    draw.text((130, 344), "Silence Every Instrument.", font=title_font, fill=(109, 40, 217, 255))

    # Subtitle
    draw.text(
        (130, 424),
        "AI vocal isolation with Breath-Flow pauses, zero cloud tracking, & offline Windows app.",
        font=sub_font,
        fill=(71, 85, 105, 255),
    )

    # Bottom feature pills
    pills = ["Pure Voice Only", "Zero Instruments", "Breath-Flow 0.8s", "Free Web + Windows App"]
    px = 130
    py = 486
    for label in pills:
        tw = len(label) * 11 + 36
        draw.rounded_rectangle([px, py, px + tw, py + 40], radius=20, fill=(245, 243, 255, 255), outline=(221, 214, 254, 255), width=1)
        draw.text((px + 18, py + 9), label, font=pill_font, fill=(91, 33, 182, 255))
        px += tw + 14

    return img.convert("RGB")


def main():
    icons_dir = "public/icons"
    os.makedirs(icons_dir, exist_ok=True)
    
    sizes = [72, 96, 128, 144, 152, 180, 192, 384, 512]
    
    for s in sizes:
        icon = create_purestem_icon(s, is_maskable=False)
        out_path = os.path.join(icons_dir, f"icon-{s}x{s}.png")
        icon.save(out_path, "PNG", optimize=True)
        print(f"Generated {out_path}")
        
    # Apple touch icon (180x180) in public root
    apple_icon = create_purestem_icon(180, is_maskable=False)
    apple_icon.save("public/apple-touch-icon.png", "PNG", optimize=True)
    print("Generated public/apple-touch-icon.png")
    
    # Maskable 512x512 icon with safe-zone margin
    maskable_512 = create_purestem_icon(512, is_maskable=True)
    maskable_512.save(os.path.join(icons_dir, "icon-maskable-512x512.png"), "PNG", optimize=True)
    print("Generated public/icons/icon-maskable-512x512.png")
    
    # Favicon / Windows desktop app icon with multi-resolution layers up to 256x256
    ico_256 = create_purestem_icon(256)
    ico_256.save(
        "public/favicon.ico",
        format="ICO",
        sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )
    print("Generated multi-res public/favicon.ico (16..256px)")

    og_img = create_og_cover()
    og_img.save("public/og-cover.png", "PNG", optimize=True)
    print("Generated public/og-cover.png (1200x630)")

if __name__ == "__main__":
    main()

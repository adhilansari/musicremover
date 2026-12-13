import os
import math
from PIL import Image, ImageDraw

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

if __name__ == "__main__":
    main()

import sys; from PIL import Image
pre, views, cols = sys.argv[1], [v.split('=')[0].lstrip('@') for v in sys.argv[2].split(',')], int(sys.argv[3]); ims = [Image.open(f'{pre}_{v}.png').convert('RGB') for v in views]; w, h = ims[0].size
o = Image.new('RGB', (w*cols, h*-(-len(ims)//cols)))
for i, m in enumerate(ims): o.paste(m, (w*(i % cols), h*(i//cols)))
o.save(pre + '_sheet.png')

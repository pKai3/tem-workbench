"""Small three-level U-Net, isolated from Workbench's runtime dependencies."""
import torch
from torch import nn
import torch.nn.functional as F

def block(a,b):
    return nn.Sequential(nn.Conv2d(a,b,3,padding=1),nn.GroupNorm(4,b),nn.ReLU(),
                         nn.Conv2d(b,b,3,padding=1),nn.GroupNorm(4,b),nn.ReLU())

class UNet(nn.Module):
    def __init__(self,base=16):
        super().__init__();self.down=nn.ModuleList([block(1,base),block(base,base*2),block(base*2,base*4)])
        self.bottom=block(base*4,base*8)
        self.up=nn.ModuleList([block(base*12,base*4),block(base*6,base*2),block(base*3,base)])
        self.head=nn.Conv2d(base,2,1)
    def forward(self,x):
        saved=[]
        for layer in self.down:
            x=layer(x);saved.append(x);x=F.max_pool2d(x,2)
        x=self.bottom(x)
        for layer,skip in zip(self.up,reversed(saved)):
            x=layer(torch.cat([F.interpolate(x,size=skip.shape[-2:],mode='bilinear',align_corners=False),skip],1))
        return self.head(x)

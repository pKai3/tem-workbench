"""python -m experiments.unet freeze|train|predict|report --help"""
import argparse
from .data import freeze

def main():
    parser=argparse.ArgumentParser(description=__doc__);commands=parser.add_subparsers(dest='command',required=True)
    p=commands.add_parser('freeze');p.add_argument('--index',required=True);p.add_argument('--study',required=True);p.add_argument('--project')
    p.add_argument('--train-samples',nargs='+',required=True);p.add_argument('--test-samples',nargs='+',required=True)
    p.add_argument('--beta-phase',default='Beta');p.add_argument('--beta-cutoff',type=float,default=50)
    p.add_argument('--exclude-phase',default='Impurities');p.add_argument('--exclude-cutoff',type=float,default=90);p.add_argument('--output',required=True)
    p=commands.add_parser('train');p.add_argument('--dataset',required=True);p.add_argument('--output',required=True)
    p.add_argument('--epochs',type=int,default=12);p.add_argument('--steps',type=int,default=32);p.add_argument('--batch',type=int,default=4)
    p.add_argument('--tile',type=int,default=256);p.add_argument('--base',type=int,default=16);p.add_argument('--seed',type=int,default=1729)
    p.add_argument('--device',choices=['auto','cpu','mps','cuda'],default='auto');p.add_argument('--threads',type=int,default=4)
    p=commands.add_parser('predict');p.add_argument('--dataset',required=True);p.add_argument('--checkpoint',required=True);p.add_argument('--output',required=True)
    p.add_argument('--device',choices=['auto','cpu','mps','cuda'],default='auto');p.add_argument('--threads',type=int,default=4)
    p=commands.add_parser('report',help='Rebuild the full-resolution viewer from saved outputs, without inference');p.add_argument('--dataset',required=True);p.add_argument('--predictions',required=True)
    args=parser.parse_args()
    if args.command=='freeze':freeze(args)
    elif args.command=='report':
        from .report import build_report
        print(build_report(args.dataset,args.predictions),flush=True)
    else:
        from .run import train,predict
        (train if args.command=='train' else predict)(args)
if __name__=='__main__':main()

#import <CoreGraphics/CoreGraphics.h>
#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

/// A finger on the simulator that flicks as a person's does: moving as it comes
/// down, and still moving when it is lifted. XCTest's own drags come to rest first,
/// and iOS then takes the page of a swipe back: in Safari as well as in Athar.
@interface Finger : NSObject
/// Tells what went wrong, or nothing.
+ (nullable NSString *)flickFrom:(CGPoint)from to:(CGPoint)to seconds:(double)seconds;
@end

NS_ASSUME_NONNULL_END
